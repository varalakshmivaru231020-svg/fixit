/**
 * Behaviour gaps carried over from the mock and closed on 2026-12-16 (apps/api/README.md, "Known limitations"):
 * unpaid-booking/order expiry (D-18), refund of a payment that arrives after cancellation, partial refunds,
 * shop coupon usage, suspension unassigning jobs, and completion not inventing a payment.
 */
import type { Api, Booking, PaymentMethod } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { transition } from '../src/domain/bookings';
import { addDays, dateKey, iso } from '../src/http/util';
import { runJob } from '../src/jobs';
import { refundSettlement, unpaidExpiry } from '../src/jobs/booking-jobs';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
const slotPool: string[] = [];
const AC_SERVICE = 'svc_split_ac_service';

async function withStore<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}
const nextSlot = () => { const id = slotPool.shift(); if (!id) throw new Error('No free slot left'); return id; };

interface TestCustomer { api: Api; id: string; addressId: string }
let phoneSeq = 300;
async function newCustomer(): Promise<TestCustomer> {
  const phone = `9000000${phoneSeq++}`;
  const { requestId } = await s.anon.auth.requestOtp(phone, 'CUSTOMER');
  const { session } = await s.anon.auth.verifyOtp(requestId, SEED.otp);
  const api = s.client(session.accessToken);
  const me = await api.customer.profile();
  const address = await api.customer.createAddress({ label: 'Home', contactName: 'Gap Tester', contactPhone: phone, line1: '1 Gap Street', area: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', isDefault: true });
  return { api, id: me.id, addressId: address.id };
}
async function book(c: TestCustomer, paymentMethod: PaymentMethod) {
  await c.api.cart.addItem(AC_SERVICE);
  return c.api.bookings.create({ addressId: c.addressId, slotId: nextSlot(), paymentMethod });
}
const minutesAgo = (m: number) => iso(new Date(Date.now() - m * 60_000));

beforeAll(async () => {
  s = await startTestServer();
  await withStore(async (store) => { (await store.kv('settings')).booking.autoAssign = false; });
  for (let d = 1; d <= 3; d++) {
    const slots = await s.anon.catalogue.slots([AC_SERVICE], dateKey(addDays(new Date(), d)));
    slotPool.push(...slots.filter((x) => x.available).map((x) => x.id));
  }
});
afterAll(async () => { await s.close(); });

describe('unpaid expiry (D-18)', () => {
  it('cancels a prepaid booking whose payment never arrived, fails its gateway attempt and frees the slot', async () => {
    const c = await newCustomer();
    const { booking, payment } = await book(c, 'UPI');
    const slotId = `slot_${dateKey(new Date(booking.scheduledStart))}_${new Date(booking.scheduledStart).toTimeString().slice(0, 5).replace(':', '')}`;
    // Fresh: nothing happens.
    await runJob(s.built.deps, unpaidExpiry);
    expect((await c.api.bookings.get(booking.id)).status).toBe('PENDING');
    // Older than the hold.
    await withStore(async (store) => { (await store.bookings.get(booking.id))!.createdAt = minutesAgo(s.built.cfg.unpaidHoldMinutes + 5); });
    await runJob(s.built.deps, unpaidExpiry);
    const after = await c.api.bookings.get(booking.id);
    expect(after.status).toBe('CANCELLED');
    expect(after.cancellationReason).toMatch(/not completed within/);
    const attempt = await withStore((store) => store.transactions.findOne({ gatewayRef: payment!.gatewayOrderId, type: 'PAYMENT' }));
    expect(attempt?.status).toBe('FAILED');
    const slots = await s.anon.catalogue.slots([AC_SERVICE], dateKey(new Date(booking.scheduledStart)));
    expect(slots.find((x) => x.id === slotId)?.available ?? true).toBe(true);
  });

  it('leaves pay-after-service bookings alone', async () => {
    const c = await newCustomer();
    const { booking } = await book(c, 'PAY_AFTER_SERVICE');
    await withStore(async (store) => { (await store.bookings.get(booking.id))!.createdAt = minutesAgo(600); });
    await runJob(s.built.deps, unpaidExpiry);
    expect((await c.api.bookings.get(booking.id)).status).toBe('CONFIRMED');
  });

  it('cancels an unpaid prepaid shop order and restores stock', async () => {
    const c = await newCustomer();
    const product = (await s.anon.shop.products({ pageSize: 50 })).items.find((p) => p.active && p.stock >= 2)!;
    const stockBefore = product.stock;
    await c.api.shop.addToCart(product.id, 1);
    const { order } = await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'CARD' });
    expect(order).toMatchObject({ status: 'PLACED', paymentStatus: 'PENDING' });
    expect((await s.anon.shop.product(product.id)).stock).toBe(stockBefore - 1);
    await withStore(async (store) => { (await store.orders.get(order.id))!.createdAt = minutesAgo(s.built.cfg.unpaidHoldMinutes + 1); });
    await runJob(s.built.deps, unpaidExpiry);
    expect((await c.api.shop.order(order.id)).status).toBe('CANCELLED');
    expect((await s.anon.shop.product(product.id)).stock).toBe(stockBefore);
  });
});

describe('payment arriving after cancellation', () => {
  it('refunds a booking payment verified after the booking was cancelled', async () => {
    const c = await newCustomer();
    const { booking, payment } = await book(c, 'UPI');
    await c.api.bookings.cancel(booking.id, 'Changed my mind');
    const orderId = payment!.gatewayOrderId;
    const res = await c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_late', signature: s.gateway.sign(orderId, 'pay_late') });
    expect(res.status).toBe('REFUND_PENDING');
    const b = await c.api.bookings.get(booking.id);
    expect(b).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'REFUND_PENDING' });
    await runJob(s.built.deps, refundSettlement);
    const settled = await c.api.bookings.get(booking.id);
    expect(settled).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    const txns = (await c.api.customer.transactions({ pageSize: 50 })).items.filter((t) => t.bookingId === booking.id);
    expect(txns.find((t) => t.type === 'PAYMENT')?.status).toBe('REFUNDED');
    expect(txns.find((t) => t.type === 'REFUND')).toMatchObject({ status: 'SUCCESS', amount: booking.breakdown.total });
  });

  it('refunds an order payment verified after the order was cancelled', async () => {
    const c = await newCustomer();
    const product = (await s.anon.shop.products({ pageSize: 50 })).items.find((p) => p.active && p.stock >= 2)!;
    await c.api.shop.addToCart(product.id, 1);
    const { order, payment } = await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'UPI' });
    await c.api.shop.cancelOrder(order.id, 'Ordered by mistake');
    const orderId = payment!.gatewayOrderId;
    const res = await c.api.payments.verify({ orderId: order.id, gatewayOrderId: orderId, gatewayPaymentId: 'pay_late_order', signature: s.gateway.sign(orderId, 'pay_late_order') });
    expect(res.status).toBe('REFUNDED');
    const o = await c.api.shop.order(order.id);
    expect(o).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    const refund = await withStore((store) => store.transactions.findOne({ orderId: order.id, type: 'REFUND' }));
    expect(refund).toMatchObject({ amount: order.total, gatewayRef: 'pay_late_order' });
  });
});

describe('refunds', () => {
  /** A completed, gateway-paid booking for the demo customer. */
  async function paidCompleted(): Promise<Booking> {
    const c = await newCustomer();
    const { booking, payment } = await book(c, 'CARD');
    const orderId = payment!.gatewayOrderId;
    const payId = `pay_${booking.id}`;
    await c.api.payments.verify({ bookingId: booking.id, gatewayOrderId: orderId, gatewayPaymentId: payId, signature: s.gateway.sign(orderId, payId) });
    return withStore(async (store) => {
      const b = (await store.bookings.get(booking.id))!;
      for (const next of ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'] as const) await transition(store, b, next, { type: 'SYSTEM', name: 'test' });
      return b;
    });
  }

  it('a partial refund keeps the payment captured and the booking paid for the remainder', async () => {
    const b = await paidCompleted();
    const admin = await s.admin('finance_manager');
    const half = Math.floor(b.breakdown.total / 2);
    const refund = await admin.admin.bookings.refund(b.id, half, 'Goodwill', 'GATEWAY');
    expect(refund).toMatchObject({ type: 'REFUND', status: 'PENDING', amount: half });
    await runJob(s.built.deps, refundSettlement);
    const after = await admin.admin.bookings.get(b.id);
    expect(after.status).toBe('REFUNDED');
    expect(after.paymentStatus).toBe('PAID');
    const payment = await withStore((store) => store.transactions.findOne({ bookingId: b.id, type: 'PAYMENT', status: ['SUCCESS', 'REFUNDED'] }));
    expect(payment?.status).toBe('SUCCESS');
    expect(after.timeline.at(-1)?.note).toMatch(/Partial refund/);
  });

  it('a full refund marks the payment and the booking refunded', async () => {
    const b = await paidCompleted();
    const admin = await s.admin('finance_manager');
    await admin.admin.bookings.refund(b.id, b.breakdown.total, 'Service not delivered', 'GATEWAY');
    await runJob(s.built.deps, refundSettlement);
    expect(await admin.admin.bookings.get(b.id)).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    const payment = await withStore((store) => store.transactions.findOne({ bookingId: b.id, type: 'PAYMENT', status: ['SUCCESS', 'REFUNDED'] }));
    expect(payment?.status).toBe('REFUNDED');
  });
});

describe('shop coupons', () => {
  it('counts a redemption at checkout against the coupon and the customer', async () => {
    const c = await newCustomer();
    const product = (await s.anon.shop.products({ pageSize: 50 })).items.find((p) => p.active && p.stock >= 1 && p.price >= 29900)!;
    expect(product, 'need a product above the WELCOME20 minimum').toBeTruthy();
    const before = await withStore(async (store) => (await store.coupons.findOne({ code: 'WELCOME20' }))!.usedCount);
    await c.api.shop.addToCart(product.id, 1);
    const { order } = await c.api.shop.checkout({ addressId: c.addressId, paymentMethod: 'PAY_AFTER_SERVICE', couponCode: 'WELCOME20' });
    expect(order.discount).toBeGreaterThan(0);
    const after = await withStore(async (store) => ({
      used: (await store.coupons.findOne({ code: 'WELCOME20' }))!.usedCount,
      mine: (await store.couponUsage.get(`cpn_welcome20:${c.id}`))?.count ?? 0,
    }));
    expect(after.used).toBe(before + 1);
    expect(after.mine).toBe(1);
  });
});

describe('technician suspension', () => {
  it('returns the suspended technician\'s upcoming jobs to the dispatch queue', async () => {
    const victim = await withStore(async (store) => {
      const assigned = await store.bookings.find({ status: ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'] }, { limit: 100 });
      for (const b of assigned) {
        const t = b.technician && (await store.technicians.get(b.technician.id));
        if (t && t.kycStatus === 'APPROVED') return { technicianId: t.id, bookingIds: assigned.filter((x) => x.technician?.id === t.id).map((x) => x.id) };
      }
      throw new Error('seed has no assigned booking with an approved technician');
    });
    const admin = await s.admin('operations_manager');
    const t = await admin.admin.technicians.setStatus(victim.technicianId, 'SUSPEND', 'Repeated no-shows');
    expect(t.kycStatus).toBe('SUSPENDED');
    for (const id of victim.bookingIds) {
      const b = await admin.admin.bookings.get(id);
      expect(b.status).toBe('CONFIRMED');
      expect(b.technician).toBeNull();
      expect(b.timeline.at(-1)?.note).toMatch(/Technician suspended/);
    }
  });
});

describe('completion and payment', () => {
  it('completing the work does not mark an unpaid prepaid booking as paid', async () => {
    const c = await newCustomer();
    const { booking } = await book(c, 'UPI');
    await withStore(async (store) => {
      const b = (await store.bookings.get(booking.id))!;
      for (const next of ['CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'] as const) await transition(store, b, next, { type: 'SYSTEM', name: 'test' });
    });
    expect(await c.api.bookings.get(booking.id)).toMatchObject({ status: 'COMPLETED', paymentStatus: 'PENDING' });
  });

  it('a pay-after-service booking stays unpaid at completion and cannot be refunded', async () => {
    const c = await newCustomer();
    const { booking } = await book(c, 'PAY_AFTER_SERVICE');
    await withStore(async (store) => {
      const b = (await store.bookings.get(booking.id))!;
      for (const next of ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'] as const) await transition(store, b, next, { type: 'SYSTEM', name: 'test' });
    });
    expect(await c.api.bookings.get(booking.id)).toMatchObject({ status: 'COMPLETED', paymentStatus: 'PAY_AFTER_SERVICE' });
    const admin = await s.admin('finance_manager');
    await expectHttpError(admin.admin.bookings.refund(booking.id, 100, 'Nothing to refund', 'MANUAL'), 409, 'NOT_REFUNDABLE');
  });
});
