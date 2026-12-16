import type { Api, Booking, PaymentMethod } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, dateKey } from '../src/http/util';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
/** Available slot ids over the next days; each booking takes its own so capacity never gets in the way. */
const slotPool: string[] = [];

const AC_SERVICE = 'svc_split_ac_service'; // ₹499 + ₹49 visit fee, 60 minutes
const AC_PRICE = 49900;
const ACTIVE = ['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];

/** Direct store access to arrange states only a technician, an admin or time can produce. */
async function withStore<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}

beforeAll(async () => {
  s = await startTestServer();
  // Without auto-assignment a confirmed booking stays CONFIRMED, which keeps the assertions exact.
  await withStore(async (store) => { (await store.kv('settings')).booking.autoAssign = false; });
  for (let d = 1; d <= 4; d++) {
    const slots = await s.anon.catalogue.slots([AC_SERVICE], dateKey(addDays(new Date(), d)));
    slotPool.push(...slots.filter((x) => x.available).map((x) => x.id));
  }
  expect(slotPool.length).toBeGreaterThan(20);
});
afterAll(async () => { await s.close(); });

const nextSlot = () => { const id = slotPool.shift(); if (!id) throw new Error('No free slot left for the test'); return id; };

interface TestCustomer { api: Api; id: string; token: string; addressId: string }

let phoneSeq = 200;
/** A new customer with one address, signed in through the OTP flow. */
async function newCustomer(): Promise<TestCustomer> {
  const phone = `9000000${phoneSeq++}`;
  const { requestId } = await s.anon.auth.requestOtp(phone, 'CUSTOMER');
  const { session } = await s.anon.auth.verifyOtp(requestId, SEED.otp);
  const api = s.client(session.accessToken);
  const me = await api.customer.profile();
  const address = await api.customer.createAddress({ label: 'Home', contactName: 'Test Customer', contactPhone: phone, line1: '12 Test Street', area: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', isDefault: true });
  return { api, id: me.id, token: session.accessToken, addressId: address.id };
}

/** Puts one AC service in the cart and books it. */
async function book(c: TestCustomer, paymentMethod: PaymentMethod = 'PAY_AFTER_SERVICE') {
  await c.api.cart.addItem(AC_SERVICE);
  return c.api.bookings.create({ addressId: c.addressId, slotId: nextSlot(), paymentMethod });
}

async function patchBooking(id: string, fn: (b: Booking, store: AppStore) => void | Promise<void>) {
  await withStore(async (store) => { const b = await store.bookings.get(id); if (!b) throw new Error('booking not found'); await fn(b, store); });
}

describe('service cart', () => {
  it('needs a customer session', async () => {
    await expectHttpError(s.anon.cart.get(), 401);
    await expectHttpError(s.anon.cart.addItem(AC_SERVICE), 401);
    await expectHttpError(s.anon.bookings.list(), 401);
  });

  it('adds, updates and removes items with totals computed on the server', async () => {
    const c = await newCustomer();
    const empty = await c.api.cart.get();
    expect(empty).toMatchObject({ items: [], couponCode: null, breakdown: { subtotal: 0, tax: 0, discount: 0, total: 0 } });

    const one = await c.api.cart.addItem(AC_SERVICE);
    expect(one.items).toHaveLength(1);
    expect(one.items[0]).toMatchObject({ serviceId: AC_SERVICE, serviceName: 'Split AC service', quantity: 1, unitPrice: AC_PRICE, optionIds: [], durationMinutes: 60 });
    const b = one.breakdown;
    expect(b.subtotal).toBe(AC_PRICE);
    expect(b.visitFee).toBe(4900);
    expect(b.tax).toBeGreaterThan(0);
    expect(b.total).toBe(b.subtotal + b.additionalCharges + b.visitFee + b.tax - b.discount);

    // Adding the same service again increases the quantity; client-sent prices are ignored.
    const res = await s.raw('POST', '/me/cart/items', { token: c.token, body: { serviceId: AC_SERVICE, quantity: 2, unitPrice: 1, total: 1 } });
    expect(res.status).toBe(200);
    const three = await c.api.cart.get();
    expect(three.items[0]).toMatchObject({ quantity: 3, unitPrice: AC_PRICE });
    expect(three.breakdown.subtotal).toBe(AC_PRICE * 3);

    const two = await c.api.cart.updateItem(AC_SERVICE, 2);
    expect(two.items[0]!.quantity).toBe(2);
    expect(two.breakdown.subtotal).toBe(AC_PRICE * 2);
    expect((await c.api.cart.updateItem(AC_SERVICE, 99)).items[0]!.quantity).toBe(10);

    // A paid option changes the unit price; unknown option ids are dropped.
    const svc = await s.anon.catalogue.service(AC_SERVICE);
    const option = svc.options[0]!;
    const withOption = await c.api.cart.updateItem(AC_SERVICE, 1, [option.id, 'no-such-option']);
    expect(withOption.items[0]).toMatchObject({ optionIds: [option.id], unitPrice: AC_PRICE + option.price, quantity: 1 });

    await expectHttpError(c.api.cart.addItem('no-such-service'), 404, 'NOT_FOUND');
    await expectHttpError(c.api.cart.updateItem('svc_window_ac_service', 1), 404, 'NOT_FOUND');
    expect((await s.raw('POST', '/me/cart/items', { token: c.token, body: {} })).status).toBe(422);
    expect((await s.raw('POST', '/me/cart/items', { token: c.token, body: { serviceId: AC_SERVICE, quantity: 'many' } })).status).toBe(422);

    // A slug resolves to the same cart line as the id.
    const bySlug = await c.api.cart.addItem(svc.slug);
    expect(bySlug.items).toHaveLength(1);
    expect(bySlug.items[0]).toMatchObject({ serviceId: AC_SERVICE, quantity: 2 });
    const afterRemove = await c.api.cart.removeItem(AC_SERVICE);
    expect(afterRemove.items).toHaveLength(0);
    expect(afterRemove.breakdown.total).toBe(0);

    await c.api.cart.addItem(AC_SERVICE);
    const gone = await c.api.cart.updateItem(AC_SERVICE, 0);
    expect(gone.items.find((i) => i.serviceId === AC_SERVICE)).toBeUndefined();
  });

  it('keeps carts separate per customer', async () => {
    const a = await newCustomer();
    const b = await newCustomer();
    await a.api.cart.addItem(AC_SERVICE);
    expect((await b.api.cart.get()).items).toHaveLength(0);
    expect((await a.api.cart.get()).items).toHaveLength(1);
  });

  it('applies a valid coupon and rejects invalid ones', async () => {
    const c = await newCustomer();
    await expectHttpError(c.api.cart.applyCoupon('WELCOME20'), 422, 'VALIDATION_ERROR'); // empty cart
    await c.api.cart.addItem(AC_SERVICE);
    await expectHttpError(c.api.cart.applyCoupon('  '), 422, 'VALIDATION_ERROR');

    const applied = await c.api.cart.applyCoupon('welcome20');
    const base = applied.breakdown.subtotal + applied.breakdown.additionalCharges;
    expect(applied.couponCode).toBe('WELCOME20');
    expect(applied.breakdown).toMatchObject({ couponCode: 'WELCOME20', discount: Math.min(20000, Math.round(base * 0.2)) });
    expect(applied.breakdown.total).toBe(base + applied.breakdown.visitFee + applied.breakdown.tax - applied.breakdown.discount);

    // Unknown, expired and inactive codes are refused, and the refused attempt clears the coupon (as in the mock).
    await expectHttpError(c.api.cart.applyCoupon('NOPE'), 422, 'COUPON_INVALID');
    const cleared = await c.api.cart.get();
    expect(cleared.couponCode).toBeNull();
    expect(cleared.breakdown.discount).toBe(0);
    const expired = await expectHttpError(c.api.cart.applyCoupon('MONSOON50'), 422, 'COUPON_INVALID');
    expect(expired.body?.message).toMatch(/expired/);
    await expectHttpError(c.api.cart.applyCoupon('FIXIT500'), 422, 'COUPON_INVALID');
    // Below the minimum amount for an eligible-service coupon.
    await expectHttpError(c.api.cart.applyCoupon('CLEAN200'), 422, 'COUPON_INVALID');

    await c.api.cart.applyCoupon('WELCOME20');
    const removed = await c.api.cart.removeCoupon();
    expect(removed.couponCode).toBeNull();
    expect(removed.breakdown.discount).toBe(0);
  });

  it('quotes the checkout total', async () => {
    const c = await newCustomer();
    const other = await newCustomer();
    const slotId = nextSlot();
    await expectHttpError(c.api.cart.quote({ addressId: c.addressId, slotId, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR'); // empty cart
    const cart = await c.api.cart.addItem(AC_SERVICE, [], 2);

    const quote = await c.api.cart.quote({ addressId: c.addressId, slotId, paymentMethod: 'UPI' });
    expect(quote).toMatchObject({ subtotal: AC_PRICE * 2, total: cart.breakdown.total, discount: 0 });
    const discounted = await c.api.cart.quote({ addressId: c.addressId, slotId, paymentMethod: 'UPI', couponCode: 'WELCOME20' });
    expect(discounted.discount).toBeGreaterThan(0);
    expect(discounted.total).toBe(quote.total - discounted.discount);
    // The quote does not change the cart.
    expect((await c.api.cart.get()).couponCode).toBeNull();

    await expectHttpError(c.api.cart.quote({ addressId: c.addressId, slotId, paymentMethod: 'UPI', couponCode: 'NOPE' }), 422, 'COUPON_INVALID');
    await expectHttpError(c.api.cart.quote({ addressId: other.addressId, slotId, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.cart.quote({ addressId: c.addressId, slotId: 'slot_bad', paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.cart.quote({ addressId: c.addressId, slotId, paymentMethod: 'CASH' as PaymentMethod }), 422, 'VALIDATION_ERROR');
    slotPool.unshift(slotId); // nothing was booked
  });
});

describe('creating bookings', () => {
  it('confirms a pay-after-service booking immediately and empties the cart', async () => {
    const c = await newCustomer();
    const cart = await c.api.cart.addItem(AC_SERVICE);
    const slotId = nextSlot();
    const res = await s.raw('POST', '/me/bookings', { token: c.token, body: { addressId: c.addressId, slotId, paymentMethod: 'PAY_AFTER_SERVICE', instructions: 'Ring the bell', total: 1, breakdown: { total: 1 } } });
    expect(res.status).toBe(201);
    const { booking, payment } = (await res.json()) as { booking: Booking; payment?: unknown };
    expect(payment).toBeUndefined();
    expect(booking).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAY_AFTER_SERVICE', paymentMethod: 'PAY_AFTER_SERVICE', instructions: 'Ring the bell', technician: null, customer: { id: c.id } });
    expect(booking.reference).toMatch(/^FX-\d+$/);
    expect(booking.startOtp).toMatch(/^\d{4}$/);
    expect(booking.breakdown.total).toBe(cart.breakdown.total); // server total, not the "1" the client sent
    expect(booking.items[0]).toMatchObject({ serviceId: AC_SERVICE, quantity: 1, unitPrice: AC_PRICE });
    expect(booking.address.id).toBe(c.addressId);
    expect(booking.timeline.map((e) => e.status)).toEqual(['PENDING', 'CONFIRMED']);

    expect((await c.api.cart.get()).items).toHaveLength(0);
    expect((await c.api.bookings.get(booking.id)).id).toBe(booking.id);
    expect((await c.api.bookings.get(booking.reference)).id).toBe(booking.id);
    expect((await c.api.customer.profile()).bookingsCount).toBe(1);
  });

  it('validates the request', async () => {
    const c = await newCustomer();
    const other = await newCustomer();
    await expectHttpError(c.api.bookings.create({ addressId: c.addressId, slotId: slotPool[0]!, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR'); // empty cart
    await c.api.cart.addItem(AC_SERVICE);
    await expectHttpError(c.api.bookings.create({ addressId: other.addressId, slotId: slotPool[0]!, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.bookings.create({ addressId: c.addressId, slotId: '', paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.bookings.create({ addressId: c.addressId, slotId: `slot_${dateKey(addDays(new Date(), -1))}_1000`, paymentMethod: 'UPI' }), 422, 'VALIDATION_ERROR'); // in the past
    await expectHttpError(c.api.bookings.create({ addressId: c.addressId, slotId: slotPool[0]!, paymentMethod: 'BITCOIN' as PaymentMethod }), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.bookings.create({ addressId: c.addressId, slotId: slotPool[0]!, paymentMethod: 'UPI', couponCode: 'NOPE' }), 422, 'COUPON_INVALID');
    expect((await c.api.bookings.list()).total).toBe(0);
    expect((await c.api.cart.get()).items).toHaveLength(1);
  });

  it('uses the cart coupon and counts its usage', async () => {
    const c = await newCustomer();
    await c.api.cart.addItem(AC_SERVICE);
    const cart = await c.api.cart.applyCoupon('WELCOME20');
    const before = await withStore(async (store) => (await store.coupons.findOne({ code: 'WELCOME20' }))!.usedCount);
    const { booking } = await c.api.bookings.create({ addressId: c.addressId, slotId: nextSlot(), paymentMethod: 'PAY_AFTER_SERVICE' });
    expect(booking.breakdown).toMatchObject({ couponCode: 'WELCOME20', discount: cart.breakdown.discount, total: cart.breakdown.total });
    const after = await withStore(async (store) => (await store.coupons.findOne({ code: 'WELCOME20' }))!.usedCount);
    expect(after).toBe(before + 1);
  });

  it('creates only one booking for a repeated Idempotency-Key', async () => {
    const c = await newCustomer();
    await c.api.cart.addItem(AC_SERVICE);
    const body = { addressId: c.addressId, slotId: nextSlot(), paymentMethod: 'PAY_AFTER_SERVICE' };
    const headers = { 'Idempotency-Key': `booking-${c.id}` };
    const first = await s.raw('POST', '/me/bookings', { token: c.token, body, headers });
    const second = await s.raw('POST', '/me/bookings', { token: c.token, body, headers });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const a = (await first.json()) as { booking: Booking };
    const b = (await second.json()) as { booking: Booking };
    expect(b.booking.id).toBe(a.booking.id);
    expect(b.booking.reference).toBe(a.booking.reference);
    expect((await c.api.bookings.list()).total).toBe(1);
  });
});

describe('online payment', () => {
  it('keeps a prepaid booking pending until the gateway signature is verified', async () => {
    const c = await newCustomer();
    const { booking, payment } = await book(c, 'UPI');
    expect(booking).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'UPI' });
    expect(payment).toMatchObject({ gatewayOrderId: expect.any(String), amount: booking.breakdown.total, key: expect.any(String) });
    const orderId = payment!.gatewayOrderId;
    const second = await book(c, 'CARD');

    const unpaid = async () => {
      const b = await c.api.bookings.get(booking.id);
      expect(b).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });
      expect((await c.api.customer.transactions({ pageSize: 50 })).items.filter((t) => t.bookingId === booking.id && t.status === 'SUCCESS')).toHaveLength(0);
    };

    // A payment id on its own (what the mock accepted) proves nothing.
    expect((await s.raw('POST', '/me/payments/verify', { token: c.token, body: { bookingId: booking.id, gatewayPaymentId: 'pay_fake' } })).status).toBe(422);
    await unpaid();
    await expectHttpError(c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_1', signature: 'not-a-signature' }), 422, 'PAYMENT_VERIFICATION_FAILED');
    await unpaid();
    // A signature for another payment id does not match.
    await expectHttpError(c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_1', signature: s.gateway.sign(orderId, 'pay_2') }), 422, 'PAYMENT_VERIFICATION_FAILED');
    await unpaid();
    // A correctly signed payment for a different booking's gateway order cannot pay this booking.
    const otherOrder = second.payment!.gatewayOrderId;
    await expectHttpError(c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: otherOrder, gatewayPaymentId: 'pay_3', signature: s.gateway.sign(otherOrder, 'pay_3') }), 422, 'PAYMENT_VERIFICATION_FAILED');
    await unpaid();
    // A made-up gateway order with a valid signature is unknown.
    await expectHttpError(c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: 'order_made_up', gatewayPaymentId: 'pay_4', signature: s.gateway.sign('order_made_up', 'pay_4') }), 422, 'PAYMENT_VERIFICATION_FAILED');
    await unpaid();
    await expectHttpError(c.api.payments.verify({ gatewayOrderId: orderId, gatewayPaymentId: 'pay_1', signature: s.gateway.sign(orderId, 'pay_1') }), 422, 'VALIDATION_ERROR');

    const ok = await c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_real_1', signature: s.gateway.sign(orderId, 'pay_real_1') });
    expect(ok).toEqual({ status: 'PAID' });
    const paid = await c.api.bookings.get(booking.id);
    expect(paid).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    expect(paid.timeline.some((e) => e.status === 'PAYMENT')).toBe(true);
    const txns = (await c.api.customer.transactions({ pageSize: 50 })).items.filter((t) => t.bookingId === booking.id);
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ status: 'SUCCESS', type: 'PAYMENT', amount: booking.breakdown.total, gatewayRef: 'pay_real_1', method: 'UPI' });

    // Verifying again is a no-op, and the other booking is still unpaid.
    expect(await c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_real_1', signature: s.gateway.sign(orderId, 'pay_real_1') })).toEqual({ status: 'PAID' });
    expect(await c.api.bookings.get(second.booking.id)).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });
    // The used gateway order cannot pay the second booking either.
    await expectHttpError(c.api.payments.verify({ bookingId: second.booking.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_real_1', signature: s.gateway.sign(orderId, 'pay_real_1') }), 422, 'PAYMENT_VERIFICATION_FAILED');
  });

  it('restarts a payment with a new gateway order', async () => {
    const c = await newCustomer();
    const { booking, payment } = await book(c, 'CARD');
    const retry = await c.api.payments.retry(booking.id);
    expect(retry).toMatchObject({ gatewayOrderId: expect.any(String), amount: booking.breakdown.total, key: expect.any(String) });
    expect(retry.gatewayOrderId).not.toBe(payment!.gatewayOrderId);
    expect(await c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: retry.gatewayOrderId, gatewayPaymentId: 'pay_retry', signature: s.gateway.sign(retry.gatewayOrderId, 'pay_retry') })).toEqual({ status: 'PAID' });
    expect(await c.api.bookings.get(booking.id)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    // The abandoned first attempt is closed.
    const txns = (await c.api.customer.transactions({ pageSize: 50 })).items.filter((t) => t.bookingId === booking.id);
    expect(txns.map((t) => t.status).sort()).toEqual(['FAILED', 'SUCCESS']);

    await expectHttpError(c.api.payments.retry(booking.id), 409, 'ALREADY_PAID');
    const cash = await book(c);
    await expectHttpError(c.api.payments.retry(cash.booking.id), 409, 'INVALID_TRANSITION');
    expect((await c.api.bookings.get(cash.booking.id)).paymentStatus).toBe('PAY_AFTER_SERVICE');
    const cancelled = await book(c, 'UPI');
    await c.api.bookings.cancel(cancelled.booking.id, 'Changed my mind');
    await expectHttpError(c.api.payments.retry(cancelled.booking.id), 409, 'INVALID_TRANSITION');
  });
});

describe('listing bookings', () => {
  it('filters upcoming, past and by status, and only shows the caller\'s bookings', async () => {
    const c = await newCustomer();
    const first = (await book(c)).booking;
    const second = (await book(c)).booking;
    const cancelled = (await book(c)).booking;
    await c.api.bookings.cancel(cancelled.id, 'No longer needed');
    const done = (await book(c)).booking;
    await patchBooking(done.id, (b) => { b.status = 'COMPLETED'; });

    const all = await c.api.bookings.list();
    expect(all).toMatchObject({ page: 1, pageSize: 20, total: 4 });
    expect(all.items.every((b) => b.customer.id === c.id)).toBe(true);

    const upcoming = await c.api.bookings.list({ status: 'upcoming' });
    expect(upcoming.total).toBe(2);
    expect(upcoming.items.map((b) => b.id).sort()).toEqual([first.id, second.id].sort());
    expect(upcoming.items.map((b) => b.scheduledStart)).toEqual([...upcoming.items.map((b) => b.scheduledStart)].sort());
    expect(upcoming.items.every((b) => ACTIVE.includes(b.status))).toBe(true);

    const past = await c.api.bookings.list({ status: 'past' });
    expect(past.total).toBe(2);
    expect(past.items.map((b) => b.id).sort()).toEqual([cancelled.id, done.id].sort());
    expect(past.items.map((b) => b.scheduledStart)).toEqual([...past.items.map((b) => b.scheduledStart)].sort().reverse());

    // An active booking whose slot ended more than a day ago also counts as past.
    await patchBooking(second.id, (b) => { b.scheduledStart = addDays(new Date(), -3).toISOString(); b.scheduledEnd = addDays(new Date(), -3).toISOString(); });
    expect((await c.api.bookings.list({ status: 'past' })).items.map((b) => b.id)).toContain(second.id);
    expect((await c.api.bookings.list({ status: 'past', pageSize: 1 })).items).toHaveLength(1);
    expect((await c.api.bookings.list({ status: 'past', pageSize: 1, page: 2 })).items).toHaveLength(1);
    expect((await c.api.bookings.list({ status: 'past', q: cancelled.reference })).items.map((b) => b.id)).toEqual([cancelled.id]);

    expect((await c.api.bookings.list({ status: 'CANCELLED' })).items.map((b) => b.id)).toEqual([cancelled.id]);
    expect((await c.api.bookings.list({ status: 'COMPLETED' })).items.map((b) => b.id)).toEqual([done.id]);
    expect((await c.api.bookings.list({ pageSize: 1 })).items).toHaveLength(1);

    // The seeded demo customer has their own history and none of these.
    const demo = await s.customer();
    const theirs = await demo.api.bookings.list({ pageSize: 200 });
    expect(theirs.total).toBeGreaterThan(0);
    expect(theirs.items.every((b) => b.customer.id === demo.id)).toBe(true);
    const demoPast = await demo.api.bookings.list({ status: 'past', pageSize: 200 });
    expect(demoPast.items.every((b) => b.customer.id === demo.id)).toBe(true);
  });
});

describe('cancelling', () => {
  it('cancels an unpaid booking and refuses a second cancellation', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await expectHttpError(c.api.bookings.cancel(booking.id, '  '), 422, 'VALIDATION_ERROR');
    const cancelled = await c.api.bookings.cancel(booking.id, 'Plans changed');
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Plans changed', paymentStatus: 'PAY_AFTER_SERVICE' });
    await expectHttpError(c.api.bookings.cancel(booking.id, 'Again'), 409, 'INVALID_TRANSITION');
    expect((await c.api.customer.transactions()).total).toBe(0);
  });

  it('starts a refund when a paid booking is cancelled', async () => {
    const c = await newCustomer();
    const { booking, payment } = await book(c, 'UPI');
    await c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: payment!.gatewayOrderId, gatewayPaymentId: 'pay_refund_me', signature: s.gateway.sign(payment!.gatewayOrderId, 'pay_refund_me') });
    const cancelled = await c.api.bookings.cancel(booking.id, 'Found another provider');
    expect(cancelled).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'REFUND_PENDING', cancellationReason: 'Found another provider' });
    const refunds = (await c.api.customer.transactions()).items.filter((t) => t.type === 'REFUND');
    expect(refunds).toHaveLength(1);
    // Cancelled inside the free window: the full amount, against the captured gateway payment.
    expect(refunds[0]).toMatchObject({ bookingId: booking.id, amount: booking.breakdown.total, status: 'PENDING', gatewayRef: 'pay_refund_me' });
  });

  it('does not allow cancelling once work has started or finished', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await patchBooking(booking.id, (b) => { b.status = 'IN_PROGRESS'; });
    await expectHttpError(c.api.bookings.cancel(booking.id, 'Too late'), 409, 'INVALID_TRANSITION');
    await patchBooking(booking.id, (b) => { b.status = 'COMPLETED'; });
    await expectHttpError(c.api.bookings.cancel(booking.id, 'Too late'), 409, 'INVALID_TRANSITION');
    // After the free window, with the technician on the way, the customer has to call support.
    const late = (await book(c)).booking;
    await patchBooking(late.id, (b) => { b.status = 'ON_THE_WAY'; b.canCancelUntil = addDays(new Date(), -1).toISOString(); });
    await expectHttpError(c.api.bookings.cancel(late.id, 'Too late'), 409, 'CANCELLATION_WINDOW_CLOSED');
    expect((await c.api.bookings.get(late.id)).status).toBe('ON_THE_WAY');
  });
});

describe('rescheduling', () => {
  it('moves the booking once and enforces the limit', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await expectHttpError(c.api.bookings.reschedule(booking.id, 'slot_bad'), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.bookings.reschedule(booking.id, ''), 422, 'VALIDATION_ERROR');
    const moved = await c.api.bookings.reschedule(booking.id, nextSlot());
    expect(moved.scheduledStart).not.toBe(booking.scheduledStart);
    expect(moved.status).toBe('CONFIRMED');
    expect(moved.timeline.at(-1)).toMatchObject({ status: 'NOTE', title: 'Rescheduled' });
    expect(new Date(moved.canCancelUntil!).getTime()).toBe(new Date(moved.scheduledStart).getTime() - 2 * 3_600_000);
    await expectHttpError(c.api.bookings.reschedule(booking.id, slotPool[0]!), 409, 'RESCHEDULE_LIMIT');

    const started = (await book(c)).booking;
    await patchBooking(started.id, (b) => { b.status = 'IN_PROGRESS'; });
    await expectHttpError(c.api.bookings.reschedule(started.id, slotPool[0]!), 409, 'INVALID_TRANSITION');
    const late = (await book(c)).booking;
    await patchBooking(late.id, (b) => { b.canRescheduleUntil = addDays(new Date(), -1).toISOString(); });
    await expectHttpError(c.api.bookings.reschedule(late.id, slotPool[0]!), 409, 'RESCHEDULE_WINDOW_CLOSED');
  });
});

describe('reviews', () => {
  it('accepts one review, only after completion', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await expectHttpError(c.api.bookings.review(booking.id, 5, 'Too early'), 409, 'INVALID_TRANSITION');
    await patchBooking(booking.id, (b) => { b.status = 'COMPLETED'; });
    await expectHttpError(c.api.bookings.review(booking.id, 9), 422, 'VALIDATION_ERROR');
    await expectHttpError(c.api.bookings.review(booking.id, 4.5), 422, 'VALIDATION_ERROR');
    const res = await s.raw('POST', `/me/bookings/${booking.id}/review`, { token: c.token, body: { rating: 5, comment: '  Spotless work  ' } });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: expect.any(String), bookingId: booking.id, rating: 5, comment: 'Spotless work', serviceName: 'Split AC service' });
    expect((await c.api.bookings.get(booking.id)).review).toMatchObject({ rating: 5, comment: 'Spotless work' });
    await expectHttpError(c.api.bookings.review(booking.id, 4), 409, 'ALREADY_REVIEWED');
    expect((await s.anon.catalogue.reviews(AC_SERVICE, { pageSize: 200 })).items.some((r) => r.bookingId === booking.id)).toBe(true);
  });
});

describe('extra work', () => {
  it('adds approved extra work to the bill and drops declined items', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await expectHttpError(c.api.bookings.approveExtraWork(booking.id, true), 409, 'NOTHING_TO_APPROVE');
    await patchBooking(booking.id, (b) => { b.status = 'IN_PROGRESS'; b.extraWork = [{ label: 'Capacitor replacement', amount: 50000, approvedByCustomer: false }]; });
    expect((await s.raw('POST', `/me/bookings/${booking.id}/extra-work`, { token: c.token, body: {} })).status).toBe(422);

    const approved = await c.api.bookings.approveExtraWork(booking.id, true);
    expect(approved.extraWork).toEqual([{ label: 'Capacitor replacement', amount: 50000, approvedByCustomer: true }]);
    expect(approved.breakdown).toMatchObject({
      additionalCharges: booking.breakdown.additionalCharges + 50000, tax: booking.breakdown.tax + 9000, total: booking.breakdown.total + 59000,
    });
    expect(approved.timeline.at(-1)).toMatchObject({ status: 'NOTE', title: 'Extra work approved', note: 'Capacitor replacement', actor: { type: 'CUSTOMER' } });
    await expectHttpError(c.api.bookings.approveExtraWork(booking.id, true), 409, 'NOTHING_TO_APPROVE');

    await patchBooking(booking.id, (b) => { b.extraWork = [...(b.extraWork ?? []), { label: 'Gas top-up', amount: 80000, approvedByCustomer: false }]; });
    const declined = await c.api.bookings.approveExtraWork(booking.id, false);
    expect(declined.extraWork).toEqual([{ label: 'Capacitor replacement', amount: 50000, approvedByCustomer: true }]);
    expect(declined.breakdown.total).toBe(approved.breakdown.total);
    expect(declined.timeline.at(-1)).toMatchObject({ title: 'Extra work declined', note: 'Gas top-up' });
  });
});

describe('invoice and technician location', () => {
  it('returns the invoice link once there is one', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await expectHttpError(c.api.bookings.invoice(booking.id), 409, 'INVOICE_NOT_READY');
    await patchBooking(booking.id, (b) => { b.status = 'COMPLETED'; b.invoiceUrl = `https://mock.fixit.in/invoices/${b.id}.pdf`; });
    expect(await c.api.bookings.invoice(booking.id)).toEqual({ url: `https://mock.fixit.in/invoices/${booking.id}.pdf` });
  });

  it('shares the technician location only while the job is live', async () => {
    const c = await newCustomer();
    const { booking } = await book(c);
    await expectHttpError(c.api.bookings.technicianLocation(booking.id), 409, 'LOCATION_UNAVAILABLE');
    const tech = await withStore(async (store) => (await store.technicians.find({ online: true, kycStatus: 'APPROVED' }, { limit: 1 }))[0]!);
    const assign = (b: Booking) => { b.technician = { id: tech.id, name: tech.name, phone: tech.phone, avatarUrl: null, rating: tech.rating }; };
    await patchBooking(booking.id, (b) => { assign(b); b.status = 'TECHNICIAN_ASSIGNED'; });
    await expectHttpError(c.api.bookings.technicianLocation(booking.id), 409, 'LOCATION_UNAVAILABLE');

    await patchBooking(booking.id, async (b, store) => { b.status = 'ON_THE_WAY'; await store.technicianLocations.put(tech.id, { lat: 12.9716, lng: 77.5946, updatedAt: '2026-01-01T00:00:00.000Z' }); });
    const loc = await c.api.bookings.technicianLocation(booking.id);
    expect(loc).toMatchObject({ lat: 12.9716, lng: 77.5946, updatedAt: '2026-01-01T00:00:00.000Z' });
    expect(loc.etaMinutes).toBeGreaterThanOrEqual(8);
    await patchBooking(booking.id, (b) => { b.status = 'ARRIVED'; });
    expect((await c.api.bookings.technicianLocation(booking.id)).etaMinutes).toBe(0);
    await patchBooking(booking.id, (b) => { b.status = 'COMPLETED'; });
    await expectHttpError(c.api.bookings.technicianLocation(booking.id), 409, 'LOCATION_UNAVAILABLE');
  });
});

describe('isolation between customers', () => {
  it('answers 404 for another customer\'s booking on every endpoint', async () => {
    const owner = await newCustomer();
    const intruder = await newCustomer();
    const { booking, payment } = await book(owner, 'UPI');
    const orderId = payment!.gatewayOrderId;
    await patchBooking(booking.id, (b) => { b.extraWork = [{ label: 'Extra', amount: 1000, approvedByCustomer: false }]; });

    for (const id of [booking.id, booking.reference]) {
      await expectHttpError(intruder.api.bookings.get(id), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.bookings.cancel(id, 'Not mine'), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.bookings.reschedule(id, slotPool[0]!), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.bookings.review(id, 1, 'Not mine'), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.bookings.approveExtraWork(id, true), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.bookings.invoice(id), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.bookings.technicianLocation(id), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.payments.retry(id), 404, 'NOT_FOUND');
      await expectHttpError(intruder.api.payments.verify({ bookingId: id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_x', signature: s.gateway.sign(orderId, 'pay_x') }), 404, 'NOT_FOUND');
    }
    await expectHttpError(intruder.api.bookings.get('bk_does_not_exist'), 404, 'NOT_FOUND');
    expect((await intruder.api.bookings.list()).total).toBe(0);

    // Nothing changed for the owner.
    const mine = await owner.api.bookings.get(booking.id);
    expect(mine).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING', review: null });
    expect(mine.extraWork).toEqual([{ label: 'Extra', amount: 1000, approvedByCustomer: false }]);

    // Technicians and admins cannot use the customer endpoints.
    const tech = await s.technician();
    await expectHttpError(tech.api.bookings.get(booking.id), 401);
    const admin = await s.admin();
    await expectHttpError(admin.bookings.get(booking.id), 401);
  });
});
