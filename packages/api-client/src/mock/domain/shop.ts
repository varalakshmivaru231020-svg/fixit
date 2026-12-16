/**
 * Shop rules: product cart pricing, stock, order status machine.
 */
import type { Address, Customer, Order, OrderStatus, PaymentMethod, Product, ProductCart, ProductCartItem, Transaction } from '../../types';
import { db } from '../db';
import { conflict, notFound, uid, validation } from '../util';
import { deliveryFor } from '../seed/shop';
import { notify } from './auth';

const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PACKED', 'CANCELLED'], PACKED: ['SHIPPED', 'CANCELLED'], SHIPPED: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'], DELIVERED: ['RETURNED'], CANCELLED: ['REFUNDED'], RETURNED: ['REFUNDED'], REFUNDED: [],
};
const CANCELLABLE: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKED'];

export function findProduct(idOrSlug: string): Product {
  const p = db.products.find((x) => x.id === idOrSlug || x.slug === idOrSlug);
  if (!p) notFound('Product');
  return p;
}
export function findOrder(id: string): Order {
  const o = db.orders.find((x) => x.id === id || x.reference === id);
  if (!o) notFound('Order');
  return o;
}

export function emptyShopCart(): ProductCart { return { items: [], subtotal: 0, delivery: 0, discount: 0, total: 0, couponCode: null }; }

export function shopCartOf(customer: Customer): ProductCart {
  return (db.shopCarts[customer.id] ??= emptyShopCart());
}

export function recalcShopCart(cart: ProductCart): ProductCart {
  // refresh snapshots from the catalogue
  cart.items = cart.items.filter((it) => db.products.some((p) => p.id === it.productId)).map((it) => {
    const p = findProduct(it.productId);
    return { ...it, name: p.name, imageUrl: p.images[0] ?? null, unitPrice: p.price, stock: p.stock };
  });
  cart.subtotal = cart.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  cart.delivery = deliveryFor(cart.subtotal);
  let discount = 0;
  if (cart.couponCode) {
    const c = db.coupons.find((x) => x.code.toLowerCase() === cart.couponCode?.toLowerCase() && x.active && !x.eligibleServiceIds.length && !x.firstBookingOnly);
    if (c && cart.subtotal >= c.minAmount) discount = c.type === 'FLAT' ? c.value : Math.min(Math.round(cart.subtotal * c.value / 100), c.maxDiscount ?? Infinity);
  }
  cart.discount = Math.min(discount, cart.subtotal);
  cart.total = cart.subtotal + cart.delivery - cart.discount;
  return cart;
}

export function setShopCartItem(cart: ProductCart, product: Product, quantity: number): ProductCart {
  if (!product.active) validation(`${product.name} is not available right now`, { productId: ['Inactive'] });
  const qty = Math.floor(quantity);
  const idx = cart.items.findIndex((it) => it.productId === product.id);
  if (qty <= 0) { if (idx >= 0) cart.items.splice(idx, 1); return recalcShopCart(cart); }
  if (qty > product.stock) conflict('OUT_OF_STOCK', `Only ${product.stock} of ${product.name} left in stock`, { quantity: [`Max ${product.stock}`] });
  const item: ProductCartItem = { productId: product.id, name: product.name, imageUrl: product.images[0] ?? null, unitPrice: product.price, quantity: qty, stock: product.stock };
  if (idx >= 0) cart.items[idx] = item; else cart.items.push(item);
  return recalcShopCart(cart);
}

export function adjustStock(product: Product, delta: number, reason: string, by: string): Product {
  const next = product.stock + delta;
  if (next < 0) conflict('OUT_OF_STOCK', `Only ${product.stock} of ${product.name} left in stock`, { productId: [product.id] });
  product.stock = next;
  (db.stockHistory[product.id] ??= []).push({ at: new Date().toISOString(), delta, reason, by, balance: next });
  return product;
}

export interface CheckoutInput { customer: Customer; cart: ProductCart; address: Address; paymentMethod: PaymentMethod; couponCode?: string | null }

export function checkout(input: CheckoutInput): { order: Order; payment?: { gatewayOrderId: string; amount: number; key: string } } {
  const { customer, cart, address } = input;
  if (!cart.items.length) validation('Your cart is empty', { items: ['Add at least one product'] });
  if (input.couponCode !== undefined) cart.couponCode = input.couponCode;
  recalcShopCart(cart);
  // Stock check first so nothing is decremented on a partial failure.
  const short: string[] = [];
  for (const it of cart.items) { const p = findProduct(it.productId); if (p.stock < it.quantity) short.push(`${p.name}: only ${p.stock} left`); }
  if (short.length) conflict('OUT_OF_STOCK', 'Some items are no longer available in the requested quantity', { items: short });
  for (const it of cart.items) adjustStock(findProduct(it.productId), -it.quantity, 'Order placed', customer.name);
  const prepaid = input.paymentMethod !== 'PAY_AFTER_SERVICE';
  const id = uid('ord_new');
  const now = new Date().toISOString();
  const order: Order = {
    id, reference: `FO-${5001 + db.orders.length}`, customer: { id: customer.id, name: customer.name, phone: customer.phone }, items: cart.items.map((it) => ({ ...it })),
    address: { ...address }, status: 'PLACED', paymentStatus: prepaid ? 'PENDING' : 'PAY_AFTER_SERVICE', paymentMethod: input.paymentMethod,
    subtotal: cart.subtotal, delivery: cart.delivery, discount: cart.discount, total: cart.total, createdAt: now, timeline: [{ status: 'PLACED', at: now }], invoiceUrl: null, trackingRef: null,
  };
  db.orders.unshift(order);
  customer.ordersCount += 1;
  db.shopCarts[customer.id] = emptyShopCart();
  notify(customer.id, { title: 'Order placed', body: `${order.reference} has been placed. We will notify you when it ships.`, type: 'ORDER', link: `/shop/orders/${order.id}` });
  return { order, payment: prepaid ? { gatewayOrderId: `order_${uid('')}`, amount: order.total, key: 'rzp_test_mockfixit' } : undefined };
}

export function recordOrderPayment(order: Order, gatewayRef: string | null): Transaction {
  const txn: Transaction = { id: uid('txn'), orderId: order.id, reference: gatewayRef ?? `pay_${uid('')}`, customer: { id: order.customer.id, name: order.customer.name }, amount: order.total, method: order.paymentMethod, status: 'SUCCESS', gatewayRef, createdAt: new Date().toISOString(), type: 'PAYMENT' };
  db.transactions.unshift(txn);
  order.paymentStatus = 'PAID';
  if (order.status === 'PLACED') transitionOrder(order, 'CONFIRMED', 'Payment received');
  return txn;
}

export function transitionOrder(order: Order, next: OrderStatus, note?: string, trackingRef?: string): Order {
  if (!ORDER_TRANSITIONS[order.status].includes(next)) conflict('INVALID_TRANSITION', `Cannot move order ${order.reference} from ${order.status} to ${next}`, { status: [`${order.status} -> ${next} is not allowed`] });
  order.status = next;
  order.timeline.push({ status: next, at: new Date().toISOString(), note });
  if (trackingRef) order.trackingRef = trackingRef;
  if (next === 'SHIPPED' && !order.trackingRef) order.trackingRef = `DLV${Math.floor(100000000 + Math.random() * 900000000)}`;
  if (next === 'DELIVERED') {
    order.invoiceUrl = `https://mock.fixit.in/invoices/${order.id}.pdf`;
    if (order.paymentMethod === 'PAY_AFTER_SERVICE') { order.paymentStatus = 'PAID'; db.transactions.unshift({ id: uid('txn'), orderId: order.id, reference: `cod_${uid('')}`, customer: order.customer, amount: order.total, method: 'PAY_AFTER_SERVICE', status: 'SUCCESS', gatewayRef: null, createdAt: new Date().toISOString(), type: 'PAYMENT' }); }
    const c = db.customers.find((x) => x.id === order.customer.id); if (c) c.totalSpent += order.total;
  }
  if (next === 'REFUNDED') order.paymentStatus = 'REFUNDED';
  const msgs: Partial<Record<OrderStatus, string>> = { CONFIRMED: 'Your order is confirmed.', SHIPPED: `Your order is on its way${order.trackingRef ? ` (tracking ${order.trackingRef})` : ''}.`, OUT_FOR_DELIVERY: 'Your order will be delivered today.', DELIVERED: 'Your order has been delivered.', REFUNDED: 'Your refund has been processed.' };
  if (msgs[next]) notify(order.customer.id, { title: `Order ${order.reference}`, body: msgs[next] as string, type: 'ORDER', link: `/shop/orders/${order.id}` });
  return order;
}

export function cancelOrder(order: Order, reason: string, refund: boolean, by: string): Order {
  if (!CANCELLABLE.includes(order.status)) conflict('INVALID_TRANSITION', `An order in status ${order.status} cannot be cancelled`);
  for (const it of order.items) { const p = db.products.find((x) => x.id === it.productId); if (p) adjustStock(p, it.quantity, `Order ${order.reference} cancelled`, by); }
  transitionOrder(order, 'CANCELLED', reason);
  if (refund && order.paymentStatus === 'PAID') {
    db.transactions.unshift({ id: uid('txn'), orderId: order.id, reference: `rfnd_${uid('')}`, customer: order.customer, amount: order.total, method: order.paymentMethod, status: 'SUCCESS', gatewayRef: null, createdAt: new Date().toISOString(), type: 'REFUND' });
    const original = db.transactions.find((t) => t.orderId === order.id && t.type === 'PAYMENT' && t.status === 'SUCCESS'); if (original) original.status = 'REFUNDED';
    transitionOrder(order, 'REFUNDED', 'Refund issued to original payment method');
  }
  return order;
}
