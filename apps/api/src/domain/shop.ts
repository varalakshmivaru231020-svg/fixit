/**
 * Shop rules: product cart pricing, stock, order status machine.
 *
 * Stock is only ever changed by loading the product through the store and mutating it (adjustStock), so the
 * row version protects it: two checkouts racing for the last unit make one of them retry and then fail with OUT_OF_STOCK.
 */
import type { Address, Customer, Order, OrderStatus, PaymentMethod, Product, ProductCart, ProductCartItem, Transaction } from '@fixit/api-client';
import { notify } from '../auth/guards';
import { conflict, notFound, validation } from '../http/errors';
import { uid } from '../http/util';
import type { GatewayOrder, PaymentGateway } from '../services';
import type { StockHistoryDoc } from '../store/collections';
import type { AppStore } from '../store/store';
import { recordCouponUse } from './bookings';
import { capturedPayment, claimGatewayPayment, openGatewayPayment, type PaymentProof } from './payments';
import { nextReference } from './references';

export const DELIVERY_FEE = 4900;
export const FREE_DELIVERY_ABOVE = 49900;
export const deliveryFor = (subtotal: number) => (subtotal === 0 || subtotal >= FREE_DELIVERY_ABOVE ? 0 : DELIVERY_FEE);

/** Seeded orders are FO-5001 onwards; new references continue after the highest existing one. */
export const ORDER_REF_PREFIX = 'FO-';
export const ORDER_REF_START = 5001;

const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED'], CONFIRMED: ['PACKED', 'CANCELLED'], PACKED: ['SHIPPED', 'CANCELLED'], SHIPPED: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'], DELIVERED: ['RETURNED'], CANCELLED: ['REFUNDED'], RETURNED: ['REFUNDED'], REFUNDED: [],
};
const CANCELLABLE: OrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKED'];
export const canTransitionOrder = (from: OrderStatus, to: OrderStatus) => ORDER_TRANSITIONS[from].includes(to);

export async function findProduct(store: AppStore, idOrSlug: string): Promise<Product> {
  const p = (await store.products.get(idOrSlug)) ?? (idOrSlug ? await store.products.findOne({ slug: idOrSlug }) : undefined);
  if (!p) notFound('Product');
  return p;
}
export async function findOrder(store: AppStore, id: string): Promise<Order> {
  const o = (await store.orders.get(id)) ?? (id ? await store.orders.findOne({ reference: id }) : undefined);
  if (!o) notFound('Order');
  return o;
}

export function emptyShopCart(): ProductCart { return { items: [], subtotal: 0, delivery: 0, discount: 0, total: 0, couponCode: null }; }

/** The customer's stored shop cart (created empty on first use). The returned document is tracked. */
export async function shopCartOf(store: AppStore, customer: Customer): Promise<ProductCart> {
  return (await store.shopCarts.get(customer.id)) ?? store.shopCarts.add(emptyShopCart(), { id: customer.id });
}

/** Refreshes item snapshots from the catalogue and recomputes totals. Mutates and returns `cart`. */
export async function recalcShopCart(store: AppStore, cart: ProductCart): Promise<ProductCart> {
  const items: ProductCartItem[] = [];
  for (const it of cart.items) {
    const p = await store.products.get(it.productId);
    if (!p) continue;
    items.push({ ...it, name: p.name, imageUrl: p.images[0] ?? null, unitPrice: p.price, stock: p.stock });
  }
  cart.items = items;
  cart.subtotal = cart.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  cart.delivery = deliveryFor(cart.subtotal);
  let discount = 0;
  if (cart.couponCode) {
    const found = await store.coupons.findOne({ code: cart.couponCode.toUpperCase() });
    const now = Date.now();
    // Shop carts accept only general coupons that are inside their validity window and not used up.
    const usable = !!found && found.active && !found.eligibleServiceIds.length && !found.firstBookingOnly
      && new Date(found.validFrom).getTime() <= now && new Date(found.validTo).getTime() >= now
      && (found.usageLimit == null || found.usedCount < found.usageLimit);
    const c = usable ? found : undefined;
    if (c && cart.subtotal >= c.minAmount) discount = c.type === 'FLAT' ? c.value : Math.min(Math.round(cart.subtotal * c.value / 100), c.maxDiscount ?? Infinity);
  }
  cart.discount = Math.min(discount, cart.subtotal);
  cart.total = cart.subtotal + cart.delivery - cart.discount;
  return cart;
}

/** Sets the quantity of one product in the cart (0 or less removes it). Mutates and returns `cart`. */
export async function setShopCartItem(store: AppStore, cart: ProductCart, product: Product, quantity: number): Promise<ProductCart> {
  if (!product.active) validation(`${product.name} is not available right now`, { productId: ['Inactive'] });
  const qty = Math.floor(quantity);
  const idx = cart.items.findIndex((it) => it.productId === product.id);
  if (qty <= 0) { if (idx >= 0) cart.items.splice(idx, 1); return recalcShopCart(store, cart); }
  if (qty > product.stock) conflict('OUT_OF_STOCK', `Only ${product.stock} of ${product.name} left in stock`, { quantity: [`Max ${product.stock}`] });
  const item: ProductCartItem = { productId: product.id, name: product.name, imageUrl: product.images[0] ?? null, unitPrice: product.price, quantity: qty, stock: product.stock };
  if (idx >= 0) cart.items[idx] = item; else cart.items.push(item);
  return recalcShopCart(store, cart);
}

/** Appends a stock history row for a product (owner = product id). */
export function recordStockHistory(store: AppStore, productId: string, entry: Omit<StockHistoryDoc, 'id' | 'at'> & { at?: string }): StockHistoryDoc {
  return store.stockHistory.add({ id: uid('stk'), at: entry.at ?? new Date().toISOString(), delta: entry.delta, reason: entry.reason, by: entry.by, balance: entry.balance }, { owner: productId });
}

/** Changes stock by `delta` (never below zero) and records history. `product` must be a document loaded through the store. */
export function adjustStock(store: AppStore, product: Product, delta: number, reason: string, by: string): Product {
  const next = product.stock + delta;
  if (next < 0) conflict('OUT_OF_STOCK', `Only ${product.stock} of ${product.name} left in stock`, { productId: [product.id] });
  product.stock = next;
  recordStockHistory(store, product.id, { delta, reason, by, balance: next });
  return product;
}

export interface CheckoutInput { customer: Customer; cart: ProductCart; address: Address; paymentMethod: PaymentMethod; couponCode?: string | null }

/**
 * Places an order from the cart: validates and decrements stock, creates the order, empties the cart and,
 * for online payment methods, opens a gateway order (PENDING transaction) that the client pays against.
 */
export async function checkout(store: AppStore, input: CheckoutInput, gateway: PaymentGateway): Promise<{ order: Order; payment?: GatewayOrder }> {
  const { customer, cart, address } = input;
  if (!cart.items.length) validation('Your cart is empty', { items: ['Add at least one product'] });
  if (input.couponCode !== undefined) cart.couponCode = input.couponCode;
  await recalcShopCart(store, cart);
  // Stock check first so nothing is decremented on a partial failure.
  const short: string[] = [];
  for (const it of cart.items) { const p = await findProduct(store, it.productId); if (p.stock < it.quantity) short.push(`${p.name}: only ${p.stock} left`); }
  if (short.length) conflict('OUT_OF_STOCK', 'Some items are no longer available in the requested quantity', { items: short });
  for (const it of cart.items) adjustStock(store, await findProduct(store, it.productId), -it.quantity, 'Order placed', customer.name);
  const prepaid = input.paymentMethod !== 'PAY_AFTER_SERVICE';
  const id = uid('ord');
  const now = new Date().toISOString();
  const order: Order = {
    id, reference: await nextReference(store, 'order_ref', 'orders', ORDER_REF_PREFIX, ORDER_REF_START), customer: { id: customer.id, name: customer.name, phone: customer.phone }, items: cart.items.map((it) => ({ ...it })),
    address: { ...address }, status: 'PLACED', paymentStatus: prepaid ? 'PENDING' : 'PAY_AFTER_SERVICE', paymentMethod: input.paymentMethod,
    subtotal: cart.subtotal, delivery: cart.delivery, discount: cart.discount, total: cart.total, createdAt: now, timeline: [{ status: 'PLACED', at: now }], invoiceUrl: null, trackingRef: null,
  };
  store.orders.add(order);
  // Redemptions count against the coupon's limits, as they do for bookings.
  if (cart.couponCode && cart.discount > 0) await recordCouponUse(store, cart.couponCode, customer.id);
  customer.ordersCount += 1;
  await store.shopCarts.put(customer.id, emptyShopCart());
  notify(store, customer.id, { title: 'Order placed', body: `${order.reference} has been placed. We will notify you when it ships.`, type: 'ORDER', link: `/shop/orders/${order.id}` });
  return { order, payment: prepaid ? await createOrderPayment(store, gateway, order) : undefined };
}

/** Opens a gateway order for an unpaid order (checkout, or a later retry). */
export function createOrderPayment(store: AppStore, gateway: PaymentGateway, order: Order): Promise<GatewayOrder> {
  return openGatewayPayment(store, gateway, { orderId: order.id, customer: order.customer, amount: order.total, method: order.paymentMethod, receipt: order.reference });
}

/** Verifies the gateway signature for this order's payment, marks it PAID and confirms a PLACED order. Throws 422 PAYMENT_VERIFICATION_FAILED otherwise. */
export async function verifyOrderPayment(store: AppStore, gateway: PaymentGateway, order: Order, proof: PaymentProof): Promise<Transaction> {
  const txn = await claimGatewayPayment(store, gateway, { orderId: order.id }, order.total, proof);
  await onOrderPaid(store, order, txn);
  return txn;
}

/** A captured gateway payment for this order (client verify or provider webhook): PAID and confirmed, or refunded when the order was cancelled meanwhile. */
export async function onOrderPaid(store: AppStore, order: Order, txn: Transaction): Promise<void> {
  order.paymentStatus = 'PAID';
  if (order.status === 'PLACED') await transitionOrder(store, order, 'CONFIRMED', 'Payment received');
  else if (order.status === 'CANCELLED') {
    // Money captured for an order that was cancelled while the checkout was open (customer, admin or unpaid-expiry): refund it.
    store.transactions.add({ id: uid('txn'), orderId: order.id, reference: uid('rfnd'), customer: { id: order.customer.id, name: order.customer.name }, amount: txn.amount, method: order.paymentMethod, status: 'PENDING', gatewayRef: txn.gatewayRef ?? null, createdAt: new Date().toISOString(), type: 'REFUND' });
    txn.status = 'REFUNDED';
    await transitionOrder(store, order, 'REFUNDED', 'Payment received after cancellation; refund issued to original payment method');
  }
}

/**
 * Records a payment that is already known to be good (no gateway involved). Online payments must go through
 * verifyOrderPayment(); never call this with an id that came from a client.
 */
export async function recordOrderPayment(store: AppStore, order: Order, gatewayRef: string | null): Promise<Transaction> {
  const txn: Transaction = { id: uid('txn'), orderId: order.id, reference: gatewayRef ?? uid('pay'), customer: { id: order.customer.id, name: order.customer.name }, amount: order.total, method: order.paymentMethod, status: 'SUCCESS', gatewayRef, createdAt: new Date().toISOString(), type: 'PAYMENT' };
  store.transactions.add(txn);
  order.paymentStatus = 'PAID';
  if (order.status === 'PLACED') await transitionOrder(store, order, 'CONFIRMED', 'Payment received');
  return txn;
}

export async function transitionOrder(store: AppStore, order: Order, next: OrderStatus, note?: string, trackingRef?: string): Promise<Order> {
  if (!canTransitionOrder(order.status, next)) conflict('INVALID_TRANSITION', `Cannot move order ${order.reference} from ${order.status} to ${next}`, { status: [`${order.status} -> ${next} is not allowed`] });
  order.status = next;
  order.timeline.push({ status: next, at: new Date().toISOString(), note });
  if (trackingRef) order.trackingRef = trackingRef;
  if (next === 'SHIPPED' && !order.trackingRef) order.trackingRef = `DLV${Math.floor(100000000 + Math.random() * 900000000)}`;
  if (next === 'DELIVERED') {
    order.invoiceUrl = `https://mock.fixit.in/invoices/${order.id}.pdf`;
    if (order.paymentMethod === 'PAY_AFTER_SERVICE') {
      order.paymentStatus = 'PAID';
      store.transactions.add({ id: uid('txn'), orderId: order.id, reference: uid('cod'), customer: { id: order.customer.id, name: order.customer.name }, amount: order.total, method: 'PAY_AFTER_SERVICE', status: 'SUCCESS', gatewayRef: null, createdAt: new Date().toISOString(), type: 'PAYMENT' });
    }
    const c = await store.customers.get(order.customer.id);
    if (c) c.totalSpent += order.total;
  }
  if (next === 'REFUNDED') order.paymentStatus = 'REFUNDED';
  const msgs: Partial<Record<OrderStatus, string>> = { CONFIRMED: 'Your order is confirmed.', SHIPPED: `Your order is on its way${order.trackingRef ? ` (tracking ${order.trackingRef})` : ''}.`, OUT_FOR_DELIVERY: 'Your order will be delivered today.', DELIVERED: 'Your order has been delivered.', REFUNDED: 'Your refund has been processed.' };
  if (msgs[next]) notify(store, order.customer.id, { title: `Order ${order.reference}`, body: msgs[next] as string, type: 'ORDER', link: `/shop/orders/${order.id}` });
  return order;
}

/**
 * Cancels an order, returns its items to stock and, when `refund` is set and the order is PAID, refunds it.
 * A payment captured through the gateway gets a PENDING refund transaction that the `refund-settlement` job
 * sends to the gateway (gatewayRef holds the gateway payment id until then); other payments are refunded at once.
 */
export async function cancelOrder(store: AppStore, order: Order, reason: string, refund: boolean, by: string): Promise<Order> {
  if (!CANCELLABLE.includes(order.status)) conflict('INVALID_TRANSITION', `An order in status ${order.status} cannot be cancelled`);
  for (const it of order.items) { const p = await store.products.get(it.productId); if (p) adjustStock(store, p, it.quantity, `Order ${order.reference} cancelled`, by); }
  await transitionOrder(store, order, 'CANCELLED', reason);
  if (refund && order.paymentStatus === 'PAID') {
    const original = await capturedPayment(store, { orderId: order.id });
    const gatewayPaymentId = original?.gatewayRef ?? null;
    store.transactions.add({ id: uid('txn'), orderId: order.id, reference: uid('rfnd'), customer: { id: order.customer.id, name: order.customer.name }, amount: order.total, method: order.paymentMethod, status: gatewayPaymentId ? 'PENDING' : 'SUCCESS', gatewayRef: gatewayPaymentId, createdAt: new Date().toISOString(), type: 'REFUND' });
    if (original) original.status = 'REFUNDED';
    await transitionOrder(store, order, 'REFUNDED', 'Refund issued to original payment method');
  }
  return order;
}

/**
 * Refunds an order that is already CANCELLED or RETURNED (the admin moving it to REFUNDED). Same money rules as
 * the refund branch of cancelOrder(): a gateway-captured payment gets a PENDING refund transaction for the
 * `refund-settlement` job, other payments are refunded at once. An order with no captured payment is refused.
 */
export async function refundOrder(store: AppStore, order: Order, note?: string): Promise<Order> {
  if (!canTransitionOrder(order.status, 'REFUNDED')) conflict('INVALID_TRANSITION', `Cannot move order ${order.reference} from ${order.status} to REFUNDED`, { status: [`${order.status} -> REFUNDED is not allowed`] });
  if (order.paymentStatus !== 'PAID') conflict('NOT_REFUNDABLE', `Order ${order.reference} has no captured payment to refund (payment status ${order.paymentStatus})`);
  const original = await capturedPayment(store, { orderId: order.id });
  const gatewayPaymentId = original?.gatewayRef ?? null;
  store.transactions.add({ id: uid('txn'), orderId: order.id, reference: uid('rfnd'), customer: { id: order.customer.id, name: order.customer.name }, amount: order.total, method: order.paymentMethod, status: gatewayPaymentId ? 'PENDING' : 'SUCCESS', gatewayRef: gatewayPaymentId, createdAt: new Date().toISOString(), type: 'REFUND' });
  if (original) original.status = 'REFUNDED';
  return transitionOrder(store, order, 'REFUNDED', note?.trim() || 'Refund issued to original payment method');
}
