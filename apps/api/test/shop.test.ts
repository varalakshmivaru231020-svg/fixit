import type { Api, Order, PaymentMethod, Product } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deliveryFor } from '../src/domain/shop';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
/** Active products with plenty of stock; each test takes its own so stock assertions do not interfere. */
let plentiful: Product[] = [];

async function withStore<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}

beforeAll(async () => {
  s = await startTestServer();
  plentiful = (await s.anon.shop.products({ pageSize: 200 })).items.filter((p) => p.stock >= 20);
  expect(plentiful.length).toBeGreaterThan(8);
});
afterAll(async () => { await s.close(); });

const nextProduct = () => { const p = plentiful.shift(); if (!p) throw new Error('No product left for the test'); return p; };
const stockOf = async (id: string) => (await s.anon.shop.product(id)).stock;
const setStock = (id: string, stock: number) => withStore(async (store) => { (await store.products.get(id))!.stock = stock; });

interface TestCustomer { api: Api; id: string; token: string; addressId: string }

let phoneSeq = 500;
async function newCustomer(): Promise<TestCustomer> {
  const phone = `9000000${phoneSeq++}`;
  const { requestId } = await s.anon.auth.requestOtp(phone, 'CUSTOMER');
  const { session } = await s.anon.auth.verifyOtp(requestId, SEED.otp);
  const api = s.client(session.accessToken);
  const me = await api.customer.profile();
  const address = await api.customer.createAddress({ label: 'Home', contactName: 'Shop Tester', contactPhone: phone, line1: '4 Market Road', area: 'Koramangala', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', isDefault: true });
  return { api, id: me.id, token: session.accessToken, addressId: address.id };
}

describe('public shop catalogue', () => {
  it('lists active product categories without a session', async () => {
    const list = await s.anon.shop.categories();
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((c) => c.active)).toBe(true);
    expect(list[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), slug: expect.any(String) });
  });

  it('lists, filters, sorts and paginates active products', async () => {
    const page = await s.anon.shop.products({ pageSize: 5 });
    expect(page).toMatchObject({ page: 1, pageSize: 5 });
    expect(page.items).toHaveLength(5);
    expect(page.total).toBeGreaterThan(5);
    expect(page.items.every((p) => p.active)).toBe(true);
    const popularity = page.items.map((p) => p.ratingCount);
    expect(popularity).toEqual([...popularity].sort((a, b) => b - a));
    const page2 = await s.anon.shop.products({ pageSize: 5, page: 2 });
    expect(page2.items.some((p) => page.items.some((x) => x.id === p.id))).toBe(false);

    const asc = (await s.anon.shop.products({ sort: 'price_asc', pageSize: 200 })).items.map((p) => p.price);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = (await s.anon.shop.products({ sort: 'price_desc', pageSize: 200 })).items.map((p) => p.price);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    const byName = (await s.anon.shop.products({ sort: 'name:asc', pageSize: 200 })).items.map((p) => p.name);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b)));

    const all = await s.anon.shop.products({ pageSize: 200 });
    expect(all.items.some((p) => p.stock === 0)).toBe(true);
    const inStock = await s.anon.shop.products({ pageSize: 200, inStock: true });
    expect(inStock.items.every((p) => p.stock > 0)).toBe(true);
    expect(inStock.total).toBeLessThan(all.total);

    const category = (await s.anon.shop.categories())[0]!;
    const byId = await s.anon.shop.products({ categoryId: category.id, pageSize: 200 });
    expect(byId.total).toBeGreaterThan(0);
    expect(byId.items.every((p) => p.categoryId === category.id)).toBe(true);
    expect((await s.anon.shop.products({ categoryId: category.slug, pageSize: 200 })).total).toBe(byId.total);
    expect((await s.anon.shop.products({ categoryId: 'no-such-category' })).total).toBe(0);

    const sample = all.items[0]!;
    expect((await s.anon.shop.products({ q: sample.name, pageSize: 200 })).items.map((p) => p.id)).toContain(sample.id);
  });

  it('returns a product by id or slug and hides inactive ones', async () => {
    const p = nextProduct();
    expect(await s.anon.shop.product(p.id)).toMatchObject({ id: p.id, name: p.name, price: p.price });
    expect((await s.anon.shop.product(p.slug)).id).toBe(p.id);
    await expectHttpError(s.anon.shop.product('no-such-product'), 404, 'NOT_FOUND');

    await withStore(async (store) => { (await store.products.get(p.id))!.active = false; });
    await expectHttpError(s.anon.shop.product(p.id), 404, 'NOT_FOUND');
    expect((await s.anon.shop.products({ pageSize: 200 })).items.map((x) => x.id)).not.toContain(p.id);
    const c = await newCustomer();
    await expectHttpError(c.api.shop.addToCart(p.id), 422, 'VALIDATION_ERROR');
  });
});

describe('product cart', () => {
  it('needs a customer session', async () => {
    await expectHttpError(s.anon.shop.cart(), 401);
    await expectHttpError(s.anon.shop.orders(), 401);
    await expectHttpError(s.anon.shop.addToCart(plentiful[0]!.id), 401);
  });

  it('adds, updates and removes products with server totals', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    const q = nextProduct();
    expect(await c.api.shop.cart()).toEqual({ items: [], subtotal: 0, delivery: 0, discount: 0, total: 0, couponCode: null });

    const one = await c.api.shop.addToCart(p.id);
    expect(one.items).toEqual([{ productId: p.id, name: p.name, imageUrl: p.images[0] ?? null, unitPrice: p.price, quantity: 1, stock: p.stock }]);
    expect(one).toMatchObject({ subtotal: p.price, delivery: deliveryFor(p.price), discount: 0, total: p.price + deliveryFor(p.price) });

    // Adding again accumulates (by slug too); client-sent prices are ignored.
    expect((await s.raw('POST', '/me/shop/cart/items', { token: c.token, body: { productId: p.slug, quantity: 2, unitPrice: 1, total: 1 } })).status).toBe(200);
    const three = await c.api.shop.cart();
    expect(three.items).toHaveLength(1);
    expect(three.items[0]).toMatchObject({ quantity: 3, unitPrice: p.price });
    expect(three.subtotal).toBe(p.price * 3);

    const both = await c.api.shop.addToCart(q.id, 2);
    const subtotal = p.price * 3 + q.price * 2;
    expect(both).toMatchObject({ subtotal, delivery: deliveryFor(subtotal), total: subtotal + deliveryFor(subtotal) });

    const updated = await c.api.shop.updateCart(q.id, 5);
    expect(updated.items.find((i) => i.productId === q.id)!.quantity).toBe(5);
    expect((await c.api.shop.updateCart(q.id, 0)).items.map((i) => i.productId)).toEqual([p.id]);
    expect((await c.api.shop.removeFromCart(p.id)).items).toHaveLength(0);

    await expectHttpError(c.api.shop.addToCart('no-such-product'), 404, 'NOT_FOUND');
    await expectHttpError(c.api.shop.updateCart('no-such-product', 1), 404, 'NOT_FOUND');
    expect((await s.raw('POST', '/me/shop/cart/items', { token: c.token, body: {} })).status).toBe(422);
    expect((await s.raw('POST', '/me/shop/cart/items', { token: c.token, body: { productId: p.id, quantity: 'lots' } })).status).toBe(422);

    // Carts are per customer.
    await c.api.shop.addToCart(p.id);
    const other = await newCustomer();
    expect((await other.api.shop.cart()).items).toHaveLength(0);
  });

  it('does not let the cart exceed the stock', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    await setStock(p.id, 3);
    await expectHttpError(c.api.shop.addToCart(p.id, 4), 409, 'OUT_OF_STOCK');
    expect((await c.api.shop.cart()).items).toHaveLength(0);
    expect((await c.api.shop.addToCart(p.id, 2)).items[0]).toMatchObject({ quantity: 2, stock: 3 });
    await expectHttpError(c.api.shop.addToCart(p.id, 2), 409, 'OUT_OF_STOCK'); // 2 + 2 > 3
    await expectHttpError(c.api.shop.updateCart(p.id, 4), 409, 'OUT_OF_STOCK');
    expect((await c.api.shop.updateCart(p.id, 3)).items[0]!.quantity).toBe(3);

    const soldOut = (await s.anon.shop.products({ pageSize: 200 })).items.find((x) => x.stock === 0)!;
    await expectHttpError(c.api.shop.addToCart(soldOut.id), 409, 'OUT_OF_STOCK');
  });
});

describe('checkout and orders', () => {
  it('places a pay-on-delivery order, takes the stock and empties the cart', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    const cart = await c.api.shop.addToCart(p.id, 2);
    const res = await s.raw('POST', '/me/shop/orders', { token: c.token, body: { addressId: c.addressId, paymentMethod: 'PAY_AFTER_SERVICE', total: 1, subtotal: 1 } });
    expect(res.status).toBe(201);
    const { order, payment } = (await res.json()) as { order: Order; payment?: unknown };
    expect(payment).toBeUndefined();
    expect(order).toMatchObject({ status: 'PLACED', paymentStatus: 'PAY_AFTER_SERVICE', paymentMethod: 'PAY_AFTER_SERVICE', subtotal: p.price * 2, delivery: cart.delivery, discount: 0, total: cart.total, customer: { id: c.id } });
    expect(order.reference).toMatch(/^FO-\d+$/);
    expect(order.items).toEqual([expect.objectContaining({ productId: p.id, quantity: 2, unitPrice: p.price })]);
    expect(order.address.id).toBe(c.addressId);

    expect(await stockOf(p.id)).toBe(p.stock - 2);
    expect((await c.api.shop.cart()).items).toHaveLength(0);
    const orders = await c.api.shop.orders();
    expect(orders).toMatchObject({ page: 1, total: 1 });
    expect(orders.items[0]!.id).toBe(order.id);
    expect((await c.api.shop.order(order.id)).reference).toBe(order.reference);
    expect((await c.api.shop.order(order.reference)).id).toBe(order.id);
    expect((await c.api.customer.profile()).ordersCount).toBe(1);
  });

  it('validates the checkout request', async () => {
    const c = await newCustomer();
    const other = await newCustomer();
    await expectHttpError(c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR'); // empty cart
    const p = nextProduct();
    await c.api.shop.addToCart(p.id);
    await expectHttpError(c.api.shop.checkout({ addressId: other.addressId, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'CASH' as PaymentMethod }), 422, 'VALIDATION_ERROR');
    expect(await stockOf(p.id)).toBe(p.stock);
    expect((await c.api.shop.orders()).total).toBe(0);
  });

  it('refuses checkout when stock ran out, without taking any stock', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    const q = nextProduct();
    await c.api.shop.addToCart(q.id, 1);
    await c.api.shop.addToCart(p.id, 2);
    await setStock(p.id, 1); // someone else bought the rest
    const err = await expectHttpError(c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'PAY_AFTER_SERVICE' }), 409, 'OUT_OF_STOCK');
    expect(err.body?.details?.items?.[0]).toContain(p.name);
    expect(await stockOf(p.id)).toBe(1);
    expect(await stockOf(q.id)).toBe(q.stock);
    expect((await c.api.shop.orders()).total).toBe(0);
    expect((await c.api.shop.cart()).items).toHaveLength(2);
  });

  it('creates only one order for a repeated Idempotency-Key', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    await c.api.shop.addToCart(p.id, 1);
    const init = { token: c.token, body: { addressId: c.addressId, paymentMethod: 'PAY_AFTER_SERVICE' }, headers: { 'Idempotency-Key': `order-${c.id}` } };
    const first = await s.raw('POST', '/me/shop/orders', init);
    const second = await s.raw('POST', '/me/shop/orders', init);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(((await second.json()) as { order: Order }).order.id).toBe(((await first.json()) as { order: Order }).order.id);
    expect((await c.api.shop.orders()).total).toBe(1);
    expect(await stockOf(p.id)).toBe(p.stock - 1);
  });

  it('cancels an order and puts the items back in stock', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    await c.api.shop.addToCart(p.id, 3);
    const { order } = await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'PAY_AFTER_SERVICE' });
    expect(await stockOf(p.id)).toBe(p.stock - 3);
    await expectHttpError(c.api.shop.cancelOrder(order.id, ' '), 422, 'VALIDATION_ERROR');

    const cancelled = await c.api.shop.cancelOrder(order.id, 'Ordered by mistake');
    expect(cancelled).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAY_AFTER_SERVICE' });
    expect(cancelled.timeline.at(-1)).toMatchObject({ status: 'CANCELLED', note: 'Ordered by mistake' });
    expect(await stockOf(p.id)).toBe(p.stock);
    await expectHttpError(c.api.shop.cancelOrder(order.id, 'Again'), 409, 'INVALID_TRANSITION');
    expect(await stockOf(p.id)).toBe(p.stock);

    // Once shipped it can no longer be cancelled by the customer.
    await c.api.shop.addToCart(p.id, 1);
    const shipped = (await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'PAY_AFTER_SERVICE' })).order;
    await withStore(async (store) => { (await store.orders.get(shipped.id))!.status = 'SHIPPED'; });
    await expectHttpError(c.api.shop.cancelOrder(shipped.id, 'Too late'), 409, 'INVALID_TRANSITION');
    expect(await stockOf(p.id)).toBe(p.stock - 1);
  });

  it('keeps an online order unpaid until the gateway signature is verified', async () => {
    const c = await newCustomer();
    const p = nextProduct();
    await c.api.shop.addToCart(p.id, 2);
    const { order, payment } = await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'UPI' });
    expect(order).toMatchObject({ status: 'PLACED', paymentStatus: 'PENDING', paymentMethod: 'UPI' });
    expect(payment).toMatchObject({ gatewayOrderId: expect.any(String), amount: order.total, key: expect.any(String) });
    const gw = payment!.gatewayOrderId;

    await c.api.shop.addToCart(p.id, 1);
    const second = await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'CARD' });

    const unpaid = async () => expect(await c.api.shop.order(order.id)).toMatchObject({ status: 'PLACED', paymentStatus: 'PENDING' });
    expect((await s.raw('POST', '/me/payments/verify', { token: c.token, body: { orderId: order.id, gatewayPaymentId: 'pay_fake' } })).status).toBe(422);
    await unpaid();
    await expectHttpError(c.api.payments.verify({ orderId: order.id, gatewayOrderId: gw, gatewayPaymentId: 'pay_1', signature: 'forged' }), 422, 'PAYMENT_VERIFICATION_FAILED');
    await unpaid();
    const otherGw = second.payment!.gatewayOrderId;
    await expectHttpError(c.api.payments.verify({ orderId: order.id, gatewayOrderId: otherGw, gatewayPaymentId: 'pay_2', signature: s.gateway.sign(otherGw, 'pay_2') }), 422, 'PAYMENT_VERIFICATION_FAILED');
    await unpaid();

    expect(await c.api.payments.verify({ orderId: order.id, gatewayOrderId: gw, gatewayPaymentId: 'pay_order_1', signature: s.gateway.sign(gw, 'pay_order_1') })).toEqual({ status: 'PAID' });
    expect(await c.api.shop.order(order.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(await c.api.shop.order(second.order.id)).toMatchObject({ status: 'PLACED', paymentStatus: 'PENDING' });
    const txns = (await c.api.customer.transactions({ pageSize: 50 })).items.filter((t) => t.orderId === order.id);
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ status: 'SUCCESS', type: 'PAYMENT', amount: order.total, gatewayRef: 'pay_order_1' });

    // Cancelling the paid order restocks it and issues a refund against the captured payment.
    const cancelled = await c.api.shop.cancelOrder(order.id, 'Changed my mind');
    expect(cancelled).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(await stockOf(p.id)).toBe(p.stock - 1); // only the second order still holds stock
    const refund = (await c.api.customer.transactions({ pageSize: 50 })).items.find((t) => t.orderId === order.id && t.type === 'REFUND');
    expect(refund).toMatchObject({ amount: order.total, gatewayRef: 'pay_order_1' });
  });

  it('answers 404 for another customer\'s order', async () => {
    const owner = await newCustomer();
    const intruder = await newCustomer();
    const p = nextProduct();
    await owner.api.shop.addToCart(p.id, 1);
    const { order, payment } = await owner.api.shop.checkout({ addressId: owner.addressId, paymentMethod: 'UPI' });
    const gw = payment!.gatewayOrderId;
    for (const id of [order.id, order.reference]) {
      await expectHttpError(intruder.api.shop.order(id), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.shop.cancelOrder(id, 'Not mine'), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.payments.verify({ orderId: id, gatewayOrderId: gw, gatewayPaymentId: 'pay_x', signature: s.gateway.sign(gw, 'pay_x') }), 404, 'NOT_FOUND');
    }
    await expectHttpError(intruder.api.shop.order('ord_does_not_exist'), 404, 'NOT_FOUND');
    expect((await intruder.api.shop.orders()).total).toBe(0);
    expect(await owner.api.shop.order(order.id)).toMatchObject({ status: 'PLACED', paymentStatus: 'PENDING' });
    expect(await stockOf(p.id)).toBe(p.stock - 1);

    // The seeded demo customer only sees their own orders.
    const demo = await s.customer();
    const theirs = await demo.api.shop.orders({ pageSize: 200 });
    expect(theirs.total).toBeGreaterThan(0);
    expect(theirs.items.every((o) => o.customer.id === demo.id)).toBe(true);
  });
});
