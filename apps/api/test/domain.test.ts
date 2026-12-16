/**
 * Domain layer against a real (in-memory) PostgreSQL with the demo seed. No HTTP: each test opens a
 * transaction with its own unit-of-work store, exactly as a request handler or job would.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Address, Booking, Coupon, Customer, PriceBreakdown, Service, Technician } from '@fixit/api-client';
import { loadConfig } from '../src/config';
import { createPglite, type Database } from '../src/db/driver';
import { migrate } from '../src/db/schema';
import { ApiFailure } from '../src/http/errors';
import type { Deps } from '../src/http/route';
import { addDays, clone, dateKey, uid } from '../src/http/util';
import { jobs, runJob } from '../src/jobs';
import { jobRequestExpiry, refundSettlement } from '../src/jobs/booking-jobs';
import { seedDatabase } from '../src/seed';
import { createServices, MockGateway } from '../src/services';
import { createStore, type AppStore } from '../src/store/store';
import {
  ACTIVE_STATUSES, SYSTEM_ACTOR, addReview, assignTechnician, cancelBooking, canTransition, checklistFor, commissionRateFor, confirmBooking, couponFor, createBooking,
  createBookingPayment, findBooking, findOpenJobRequest, linesFrom, openJobRequestsFor, priceLines, recordPayment, refundBooking, rescheduleBooking, resolveSlot,
  slotsFor, suggestTechnicians, toJobRequest, transition, unassignTechnician, verifyBookingPayment, type Actor,
} from '../src/domain/bookings';
import { approvePayout, availableOf, balanceOf, earningsSeries, earningsSummary, ledgerOf, lockedOf, markPayoutPaid, postLedger, rejectPayout, requestPayout } from '../src/domain/ledger';
import { computeBreakdown, computeCommission, evaluateCoupon, serviceDuration, toCartItem, unitPriceOf, type PricedLine } from '../src/domain/pricing';
import { adjustStock, cancelOrder, checkout, deliveryFor, findOrder, findProduct, recalcShopCart, setShopCartItem, shopCartOf, transitionOrder, verifyOrderPayment } from '../src/domain/shop';

let db: Database;
let deps: Deps;
let gateway: MockGateway;
const jobErrors: unknown[] = [];

class Rollback extends Error {}

/** Runs fn in a transaction and commits. */
function tx<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}
/** Runs fn in a transaction that is always rolled back, so the test leaves no trace. */
async function scratch<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await db.transaction(async (q) => { const store = createStore(q); out = await fn(store); await store.flush(); throw new Rollback(); });
  } catch (e) { if (!(e instanceof Rollback)) throw e; }
  return out as T;
}
async function expectFail(p: Promise<unknown> | (() => unknown), status: number, code: string): Promise<ApiFailure> {
  try { await (typeof p === 'function' ? p() : p); } catch (e) {
    if (!(e instanceof ApiFailure)) throw e;
    expect({ status: e.status, code: e.code }).toEqual({ status, code });
    return e;
  }
  throw new Error(`Expected ${status} ${code}, but the call succeeded`);
}

const CUSTOMER_ACTOR: Actor = { type: 'CUSTOMER', name: 'Test Customer' };
const ADMIN_ACTOR: Actor = { type: 'ADMIN', name: 'Test Admin' };
const TECH_ACTOR: Actor = { type: 'TECHNICIAN', name: 'Test Technician' };

let phoneSeq = 0;
/** A brand-new customer with one address (no bookings, so first-booking rules apply). */
async function newCustomer(store: AppStore): Promise<{ customer: Customer; address: Address }> {
  const template = (await store.customers.find({ status: 'ACTIVE' }, { limit: 1 }))[0] as Customer;
  const customer = store.customers.add({ ...clone(template), id: uid('cus'), name: 'Test Customer', phone: `90000${String(10000 + phoneSeq++)}`, bookingsCount: 0, ordersCount: 0, totalSpent: 0 });
  const area = (await store.areas.find({ active: true }, { limit: 1 }))[0];
  const address: Address = { id: uid('addr'), label: 'Home', contactName: customer.name, contactPhone: customer.phone, line1: '1 Test Street', area: area?.name ?? 'Jayanagar', city: 'Bengaluru', state: 'Karnataka', pincode: area?.pincodes[0] ?? '560011', isDefault: true };
  store.addresses.add(address, { owner: customer.id });
  return { customer, address };
}
/** Lines worth at least `minBase` paise of one active service. */
async function linesWorth(store: AppStore, minBase = 60000): Promise<PricedLine[]> {
  const service = await store.services.get('svc_split_ac_service') ?? (await store.services.find({ active: true }, { limit: 1 }))[0] as Service;
  const quantity = Math.min(10, Math.max(1, Math.ceil(minBase / service.price)));
  return linesFrom(store, [{ serviceId: service.id, quantity }]);
}
let slotCursor = 0;
/** An available slot id 2..6 days ahead; each call returns a different one. */
async function freeSlot(store: AppStore): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const n = slotCursor++;
    const day = dateKey(addDays(new Date(), 2 + (n % 5)));
    const slots = (await slotsFor(store, day)).filter((s) => s.available);
    const slot = slots[Math.floor(n / 5) % Math.max(1, slots.length)];
    if (slot) return slot.id;
  }
  throw new Error('No free slot found');
}
async function newBooking(store: AppStore, opts: { paymentMethod?: Booking['paymentMethod']; couponCode?: string | null; slotId?: string } = {}) {
  const { customer, address } = await newCustomer(store);
  const lines = await linesWorth(store);
  const booking = await createBooking(store, { customer, lines, address, slotId: opts.slotId ?? (await freeSlot(store)), paymentMethod: opts.paymentMethod ?? 'PAY_AFTER_SERVICE', couponCode: opts.couponCode, actor: CUSTOMER_ACTOR });
  return { booking, customer, address, lines };
}
/** Best technician with no overlapping job for this booking. */
async function freeTechnician(store: AppStore, b: Booking): Promise<Technician> {
  const pick = (await suggestTechnicians(store, b)).find((s) => !s.conflicts.some((c) => c.startsWith('Busy')));
  if (!pick) throw new Error('No free technician');
  return pick.technician;
}
/** Pays a prepaid booking through the gateway port with a valid signature and confirms it. */
async function payOnline(store: AppStore, b: Booking) {
  const order = await createBookingPayment(store, gateway, b);
  const gatewayPaymentId = uid('pay');
  await verifyBookingPayment(store, gateway, b, { gatewayOrderId: order.gatewayOrderId, gatewayPaymentId, signature: gateway.sign(order.gatewayOrderId, gatewayPaymentId) });
  await confirmBooking(store, b, SYSTEM_ACTOR);
  return { order, gatewayPaymentId };
}

beforeAll(async () => {
  db = await createPglite('memory://');
  await migrate(db);
  await seedDatabase(db, { env: 'test' });
  const cfg = loadConfig({ env: 'test', runJobs: false, logLevel: 'silent' });
  const services = createServices(cfg, () => {});
  gateway = services.gateway as MockGateway;
  deps = { cfg, db, services, log: { info() {}, warn() {}, error(e) { jobErrors.push(e); } } };
  // Assignment is driven explicitly in these tests; one test turns auto-assign back on.
  await tx(async (store) => { (await store.kv('settings')).booking.autoAssign = false; });
});
afterAll(async () => { await db.close(); });

/* ------------------------------------------------------------------ pricing */
describe('pricing', () => {
  const svc = (over: Partial<Service>): Service => ({
    id: 's1', categoryId: 'c1', categoryName: 'AC', name: 'Service', slug: 'service', description: '', images: ['img.png'], price: 49900, visitFee: 9900, durationMinutes: 60, taxRatePercent: 18,
    additionalCharges: [], options: [], serviceAreaIds: [], active: true, rating: 4.5, ratingCount: 10, completedCount: 5, tags: [], ...over,
  });
  const a = svc({ options: [{ id: 'o1', name: 'Deep', price: 10000 }, { id: 'o2', name: 'Other', price: 7000 }], additionalCharges: [{ label: 'Material', amount: 5000, optional: false }, { label: 'Ladder', amount: 3000, optional: true }] });
  const b = svc({ id: 's2', price: 20000, visitFee: 4900, taxRatePercent: 5, durationMinutes: 45 });
  const lines: PricedLine[] = [{ service: a, optionIds: ['o1'], quantity: 2 }, { service: b, optionIds: [], quantity: 1 }];

  it('computes the price breakdown in paise', () => {
    expect(unitPriceOf(a, ['o1'])).toBe(59900);
    const bd = computeBreakdown({ lines, discount: 10000, couponCode: 'X' });
    // subtotal 2*59900 + 20000; mandatory extras 5000; highest visit fee 9900;
    // tax round(124800*18%) + round(20000*5%) + round(9900*18%) = 22464 + 1000 + 1782
    expect(bd).toEqual({ subtotal: 139800, additionalCharges: 5000, visitFee: 9900, tax: 25246, discount: 10000, total: 169946, couponCode: 'X', couponMessage: null });
    expect(computeBreakdown({ lines, discount: 999999999 }).discount).toBe(144800); // never more than the service charges
    expect(computeBreakdown({ lines: [] })).toMatchObject({ subtotal: 0, visitFee: 0, tax: 0, total: 0 });
    expect(serviceDuration(lines)).toBe(165);
    expect(serviceDuration([])).toBe(60);
    expect(toCartItem(lines[0] as PricedLine)).toMatchObject({ serviceId: 's1', quantity: 2, unitPrice: 59900, durationMinutes: 120, imageUrl: 'img.png' });
  });

  it('computes commission with the minimum platform fee and the gross cap', () => {
    const bd = (over: Partial<PriceBreakdown>): PriceBreakdown => ({ subtotal: 100000, additionalCharges: 0, visitFee: 9900, tax: 19782, discount: 10000, total: 119682, ...over });
    expect(computeCommission(bd({}), 20, 4900)).toEqual({ platform: 20000, technician: 79900, ratePercent: 20 });
    expect(computeCommission(bd({ subtotal: 10000, discount: 0 }), 20, 4900)).toEqual({ platform: 4900, technician: 15000, ratePercent: 20 });
    expect(computeCommission(bd({ subtotal: 3000, visitFee: 0, discount: 0 }), 20, 4900)).toEqual({ platform: 3000, technician: 0, ratePercent: 20 });
    expect(computeCommission(bd({ subtotal: 33333, discount: 0 }), 15)).toMatchObject({ platform: 5000 }); // round(4999.95)
  });

  describe('coupon evaluation', () => {
    const now = new Date();
    const coupon = (over: Partial<Coupon>): Coupon => ({ id: 'c', code: 'SAVE', type: 'PERCENT', value: 20, maxDiscount: 20000, minAmount: 30000, validFrom: addDays(now, -1).toISOString(), validTo: addDays(now, 1).toISOString(), usageLimit: 10, perUserLimit: 1, usedCount: 0, eligibleServiceIds: [], firstBookingOnly: false, active: true, ...over });
    const ctx = (c: Coupon | undefined, over: Record<string, unknown> = {}) => ({ coupon: c, code: 'save', base: 50000, serviceIds: ['s1'], customerBookingsCount: 0, customerUsage: 0, now, ...over });
    const message = (r: ReturnType<typeof evaluateCoupon>) => (r.ok ? 'OK' : r.message);

    it('accepts a valid coupon and caps the discount', () => {
      expect(evaluateCoupon(ctx(coupon({})))).toMatchObject({ ok: true, discount: 10000 });
      expect(evaluateCoupon(ctx(coupon({}), { base: 500000 }))).toMatchObject({ ok: true, discount: 20000 }); // maxDiscount
      expect(evaluateCoupon(ctx(coupon({ type: 'FLAT', value: 90000, maxDiscount: null })))).toMatchObject({ ok: true, discount: 50000 }); // never above base
      expect(evaluateCoupon(ctx(coupon({ value: 33 }), { base: 33333 }))).toMatchObject({ ok: true, discount: 11000 }); // round(10999.89)
    });
    it('rejects unknown, inactive, expired and not-yet-valid coupons', () => {
      expect(message(evaluateCoupon(ctx(undefined)))).toBe('Coupon SAVE is not valid');
      expect(message(evaluateCoupon(ctx(coupon({ active: false }))))).toBe('This coupon is no longer active');
      expect(message(evaluateCoupon(ctx(coupon({ validTo: addDays(now, -0.5).toISOString() }))))).toBe('This coupon has expired');
      expect(message(evaluateCoupon(ctx(coupon({ validFrom: addDays(now, 0.5).toISOString() }))))).toBe('This coupon is not valid yet');
    });
    it('enforces minimum amount, usage limits, first booking and eligible services', () => {
      expect(message(evaluateCoupon(ctx(coupon({}), { base: 20000 })))).toBe('Add services worth ₹100 more to use this coupon (minimum ₹300)');
      expect(message(evaluateCoupon(ctx(coupon({ usedCount: 10 }))))).toBe('This coupon has been fully redeemed');
      expect(message(evaluateCoupon(ctx(coupon({}), { customerUsage: 1 })))).toBe('You have already used this coupon');
      expect(message(evaluateCoupon(ctx(coupon({ firstBookingOnly: true }), { customerBookingsCount: 2 })))).toBe('This coupon is only valid on your first booking');
      expect(message(evaluateCoupon(ctx(coupon({ eligibleServiceIds: ['other'] }))))).toBe('This coupon does not apply to the selected services');
      expect(evaluateCoupon(ctx(coupon({ eligibleServiceIds: ['s1', 'other'] }))).ok).toBe(true);
    });
  });

  it('evaluates seeded coupons against stored bookings and usage', async () => {
    await scratch(async (store) => {
      const { customer } = await newCustomer(store);
      const lines = await linesWorth(store);
      const base = await priceLines(store, lines, customer, null, true);
      expect(base.discount).toBe(0);
      expect(base.total).toBe(base.subtotal + base.additionalCharges + base.visitFee + base.tax);

      // FIXIT100: flat 100 off the first booking; the code is matched case-insensitively.
      const first = await priceLines(store, lines, customer, 'fixit100', true);
      expect(first).toMatchObject({ discount: 10000, couponCode: 'FIXIT100', couponMessage: 'FIXIT100 applied', total: base.total - 10000 });

      // A customer who already has bookings cannot use it.
      const regular = (await store.customers.find({ status: 'ACTIVE' })).find((c) => c.bookingsCount > 3) as Customer;
      expect(await store.bookings.count({ customerId: regular.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } })).toBeGreaterThan(0);
      const e = await expectFail(priceLines(store, lines, regular, 'FIXIT100', true), 422, 'COUPON_INVALID');
      expect(e.message).toBe('This coupon is only valid on your first booking');
      // Non-strict pricing keeps the base price and explains why.
      expect(await priceLines(store, lines, regular, 'FIXIT100', false)).toMatchObject({ discount: 0, total: base.total, couponCode: 'FIXIT100', couponMessage: 'This coupon is only valid on your first booking' });

      expect((await expectFail(priceLines(store, lines, customer, 'MONSOON50', true), 422, 'COUPON_INVALID')).message).toBe('This coupon has expired');
      expect((await expectFail(priceLines(store, lines, customer, 'FIXIT500', true), 422, 'COUPON_INVALID')).message).toBe('This coupon is no longer active');
      expect((await expectFail(priceLines(store, lines, customer, 'NOPE', true), 422, 'COUPON_INVALID')).message).toBe('Coupon NOPE is not valid');
      expect((await expectFail(priceLines(store, lines, customer, 'CLEAN200', true), 422, 'COUPON_INVALID')).message).toBe('This coupon does not apply to the selected services');

      // Minimum amount: one cheap line against WELCOME20 (minimum ₹299).
      const cheap = (await store.services.find({ active: true })).find((s) => s.price + s.additionalCharges.filter((c) => !c.optional).reduce((n, c) => n + c.amount, 0) < 29900);
      if (cheap) {
        const cheapLines = await linesFrom(store, [{ serviceId: cheap.id, quantity: 1 }]);
        expect((await expectFail(priceLines(store, cheapLines, customer, 'WELCOME20', true), 422, 'COUPON_INVALID')).message).toMatch(/^Add services worth ₹/);
      }

      // Per-user limit (WELCOME20 allows 2 uses per customer).
      expect((await couponFor(store, 'WELCOME20', customer, lines, base))?.ok).toBe(true);
      store.couponUsage.add({ count: 2 }, { id: `cpn_welcome20:${customer.id}` });
      const used = await couponFor(store, 'WELCOME20', customer, lines, base);
      expect(used).toEqual({ ok: false, message: 'You have already used this coupon' });
      expect(await couponFor(store, null, customer, lines, base)).toBeNull();
    });
  });

  it('counts coupon usage when a booking is created, and then enforces the limits', async () => {
    await scratch(async (store) => {
      const before = (await store.coupons.get('cpn_fixit100') as Coupon).usedCount;
      const { booking, customer, address, lines } = await newBooking(store, { couponCode: 'FIXIT100' });
      expect(booking.breakdown).toMatchObject({ discount: 10000, couponCode: 'FIXIT100' });
      expect((await store.coupons.get('cpn_fixit100') as Coupon).usedCount).toBe(before + 1);
      expect((await store.couponUsage.get(`cpn_fixit100:${customer.id}`))?.count).toBe(1);
      expect(customer.bookingsCount).toBe(1);
      // Second booking with the same code: per-user limit reached (checked before first-booking-only).
      const again = createBooking(store, { customer, lines, address, slotId: await freeSlot(store), paymentMethod: 'PAY_AFTER_SERVICE', couponCode: 'FIXIT100', actor: CUSTOMER_ACTOR });
      expect((await expectFail(again, 422, 'COUPON_INVALID')).message).toBe('You have already used this coupon');
    });
  });
});

/* ------------------------------------------------------------------ slots */
describe('slots', () => {
  it('generates one slot per slot duration inside operating hours', async () => {
    await scratch(async (store) => {
      const day = dateKey(addDays(new Date(), 3));
      const slots = await slotsFor(store, day);
      expect(slots).toHaveLength(12); // 08:00..20:00 in 60-minute slots
      expect(slots[0]).toMatchObject({ id: `slot_${day}_0800` });
      expect(slots[11]).toMatchObject({ id: `slot_${day}_1900` });
      expect(new Date((slots[0] as { start: string }).start).getHours()).toBe(8);
      expect(new Date((slots[0] as { end: string }).end).getTime() - new Date((slots[0] as { start: string }).start).getTime()).toBe(3_600_000);
      expect(slots.some((s) => s.available)).toBe(true);
      for (const s of slots) expect(s.available).toBe((s.capacityLeft ?? 0) > 0);

      const past = await slotsFor(store, dateKey(addDays(new Date(), -1)));
      expect(past.every((s) => !s.available && s.capacityLeft === 0)).toBe(true);
    });
  });

  it('reduces capacity by the active bookings in a slot', async () => {
    await scratch(async (store) => {
      const id = await freeSlot(store);
      const day = id.slice(5, 15);
      const before = (await slotsFor(store, day)).find((s) => s.id === id)?.capacityLeft as number;
      const { booking } = await newBooking(store, { slotId: id });
      expect((await slotsFor(store, day)).find((s) => s.id === id)?.capacityLeft).toBe(before - 1);
      await cancelBooking(store, booking, ADMIN_ACTOR, 'test', { refund: false, byCustomer: false });
      expect((await slotsFor(store, day)).find((s) => s.id === id)?.capacityLeft).toBe(before);
    });
  });

  it('resolves a slot id and rejects bad ones', async () => {
    await scratch(async (store) => {
      const id = await freeSlot(store);
      const { start, end } = await resolveSlot(store, id, 90);
      expect(end.getTime() - start.getTime()).toBe(90 * 60_000);
      expect(`slot_${dateKey(start)}_${String(start.getHours()).padStart(2, '0')}00`).toBe(id);
      const day = dateKey(addDays(new Date(), 3));
      expect((await expectFail(resolveSlot(store, undefined, 60), 422, 'VALIDATION_ERROR')).message).toBe('Please choose a time slot');
      expect((await expectFail(resolveSlot(store, 'tomorrow-9am', 60), 422, 'VALIDATION_ERROR')).message).toBe('Invalid slot');
      expect((await expectFail(resolveSlot(store, `slot_${day}_2300`, 60), 422, 'VALIDATION_ERROR')).message).toBe('That slot is outside operating hours');
      const yesterday = `slot_${dateKey(addDays(new Date(), -1))}_1000`;
      expect((await expectFail(resolveSlot(store, yesterday, 60), 422, 'VALIDATION_ERROR')).message).toMatch(/no longer available/);
      await expect(resolveSlot(store, yesterday, 60, { allowPast: true })).resolves.toBeTruthy();
    });
  });
});

/* ------------------------------------------------------------------ bookings */
describe('booking lifecycle', () => {
  it('creates bookings with unique references after the seeded ones', async () => {
    await scratch(async (store) => {
      const seeded = await store.bookings.count();
      const a = await newBooking(store);
      const b = await newBooking(store);
      expect(a.booking.reference).toBe(`FX-${2001 + seeded}`);
      expect(b.booking.reference).toBe(`FX-${2002 + seeded}`);
      expect(await findBooking(store, a.booking.reference)).toBe(a.booking);
      expect(await findBooking(store, a.booking.id)).toBe(a.booking);
      await expectFail(findBooking(store, 'FX-1'), 404, 'NOT_FOUND');
      // pay-after-service: confirmed straight away, nothing to pay online
      expect(a.booking).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAY_AFTER_SERVICE', technician: null });
      expect(a.booking.timeline.map((e) => e.status)).toEqual(['PENDING', 'CONFIRMED']);
      expect(a.booking.startOtp).toMatch(/^\d{4}$/);
      expect(a.booking.commission).toEqual(computeCommission(a.booking.breakdown, await commissionRateFor(store, a.booking), 4900));
      expect((await checklistFor(store, a.booking)).length).toBe(6);
      expect((await store.notifications.find({ owner: a.customer.id })).map((n) => n.title)).toContain('Booking confirmed');
    });
  });

  it('auto-assigns a technician on confirmation when enabled', async () => {
    await scratch(async (store) => {
      (await store.kv('settings')).booking.autoAssign = true;
      const { booking } = await newBooking(store);
      expect(booking.status).toBe('TECHNICIAN_ASSIGNED');
      expect(booking.technician).toBeTruthy();
      const requests = await openJobRequestsFor(store, booking.technician?.id as string);
      expect(requests.some((r) => r.booking.id === booking.id)).toBe(true);
    });
  });

  it('allows the documented transitions and rejects the rest', async () => {
    expect(canTransition('PENDING', 'CONFIRMED')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'CANCELLED')).toBe(false);
    expect(canTransition('REFUNDED', 'PENDING')).toBe(false);
    await scratch(async (store) => {
      const { booking } = await newBooking(store);
      const e = await expectFail(transition(store, booking, 'COMPLETED', ADMIN_ACTOR), 409, 'INVALID_TRANSITION');
      expect(e.message).toBe(`Cannot move booking ${booking.reference} from CONFIRMED to COMPLETED`);
      await expectFail(transition(store, booking, 'ON_THE_WAY', TECH_ACTOR), 409, 'INVALID_TRANSITION');
      await expectFail(unassignTechnician(store, booking, ADMIN_ACTOR, 'nobody there'), 409, 'INVALID_TRANSITION');
      expect(booking.status).toBe('CONFIRMED');
    });
  });

  it('settles a completed job: ledger credit, commission, counters and invoice', async () => {
    await scratch(async (store) => {
      const { booking, customer } = await newBooking(store);
      const tech = await freeTechnician(store, booking);
      const before = { balance: await balanceOf(store, tech.id), jobs: tech.jobsCompleted, load: tech.currentLoad, entries: (await ledgerOf(store, tech.id)).length };
      const service = await store.services.get(booking.items[0]?.serviceId) as Service;
      const completedBefore = service.completedCount;

      await assignTechnician(store, booking, tech, ADMIN_ACTOR);
      expect(booking).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', technician: { id: tech.id } });
      expect(tech.currentLoad).toBe(before.load + 1);
      for (const next of ['TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'] as const) await transition(store, booking, next, TECH_ACTOR);
      await expectFail(cancelBooking(store, booking, CUSTOMER_ACTOR, 'too late', { refund: true, byCustomer: true }), 409, 'INVALID_TRANSITION');
      // Approved extra work is folded into the final bill with 18% tax.
      booking.extraWork = [{ label: 'Capacitor', amount: 20000, approvedByCustomer: true }, { label: 'Not approved', amount: 99900, approvedByCustomer: false }];
      const totalBefore = booking.breakdown.total;
      const extrasBefore = booking.breakdown.additionalCharges;
      await transition(store, booking, 'COMPLETED', TECH_ACTOR);

      expect(booking.status).toBe('COMPLETED');
      expect(booking.breakdown.additionalCharges).toBe(extrasBefore + 20000);
      expect(booking.breakdown.total).toBe(totalBefore + 20000 + 3600);
      const rate = await commissionRateFor(store, booking);
      expect(booking.commission).toEqual(computeCommission(booking.breakdown, rate, 4900));
      expect(booking.invoiceUrl).toContain(booking.id);
      expect(booking.paymentStatus).toBe('PAY_AFTER_SERVICE'); // cash is still to be collected

      const commission = booking.commission as NonNullable<Booking['commission']>;
      const ledger = await ledgerOf(store, tech.id);
      const posted = ledger.filter((e) => e.bookingId === booking.id);
      expect(ledger).toHaveLength(before.entries + 2);
      expect(posted.map((e) => [e.type, e.amount])).toEqual([['CREDIT', commission.platform + commission.technician], ['COMMISSION', -commission.platform]]);
      expect(posted[0]?.balanceAfter).toBe(before.balance + commission.platform + commission.technician);
      expect(posted[1]?.balanceAfter).toBe(before.balance + commission.technician);
      expect(await balanceOf(store, tech.id)).toBe(before.balance + commission.technician);
      expect(tech.jobsCompleted).toBe(before.jobs + 1);
      expect(tech.currentLoad).toBe(before.load);
      expect(customer.totalSpent).toBe(booking.breakdown.total);
      expect(service.completedCount).toBe(completedBefore + (booking.items[0]?.quantity ?? 0));

      // Technician collects cash afterwards.
      recordPayment(store, booking, 'PAY_AFTER_SERVICE', null, TECH_ACTOR);
      expect(booking.paymentStatus).toBe('PAID');
      expect(await store.transactions.findOne({ bookingId: booking.id, type: 'PAYMENT', status: 'SUCCESS' })).toMatchObject({ amount: booking.breakdown.total, method: 'PAY_AFTER_SERVICE' });

      // Review folds into the technician's average.
      const ratingBefore = { rating: tech.rating, count: tech.ratingCount };
      await expectFail(addReview(store, booking, 7, 'x'), 422, 'VALIDATION_ERROR');
      const review = await addReview(store, booking, 5, '  Great  ');
      expect(review).toMatchObject({ rating: 5, comment: 'Great', bookingId: booking.id });
      expect(tech.ratingCount).toBe(ratingBefore.count + 1);
      expect(tech.rating).toBe(Math.round(((ratingBefore.rating * ratingBefore.count + 5) / (ratingBefore.count + 1)) * 10) / 10);
      await expectFail(addReview(store, booking, 4, undefined), 409, 'ALREADY_REVIEWED');
    });
  });

  it('uses the most specific active commission rule', async () => {
    await scratch(async (store) => {
      const { booking } = await newBooking(store);
      expect(await commissionRateFor(store, booking)).toBe(20); // global rule
      const serviceId = booking.items[0]?.serviceId as string;
      const service = await store.services.get(serviceId) as Service;
      store.commissionRules.add({ id: 'cr_cat_test', scope: 'CATEGORY', scopeId: service.categoryId, scopeName: 'cat', ratePercent: 12, minPlatformFee: 0, effectiveFrom: new Date().toISOString(), active: true });
      expect(await commissionRateFor(store, booking)).toBe(12);
      store.commissionRules.add({ id: 'cr_svc_test', scope: 'SERVICE', scopeId: serviceId, scopeName: 'svc', ratePercent: 9, minPlatformFee: 0, effectiveFrom: new Date().toISOString(), active: true });
      expect(await commissionRateFor(store, booking)).toBe(9);
      (await store.commissionRules.get('cr_svc_test') as { active: boolean }).active = false;
      expect(await commissionRateFor(store, booking)).toBe(12);
    });
  });
});

/* ------------------------------------------------------------------ assignment */
describe('assignment and suggestions', () => {
  it('ranks approved technicians and flags the busy one', async () => {
    await scratch(async (store) => {
      const slotId = await freeSlot(store);
      const a = await newBooking(store, { slotId });
      const b = await newBooking(store, { slotId });
      const suggestions = await suggestTechnicians(store, a.booking);
      expect(suggestions.length).toBeGreaterThan(0);
      expect(suggestions.length).toBeLessThanOrEqual(8);
      expect(suggestions.map((s) => s.score)).toEqual([...suggestions.map((s) => s.score)].sort((x, y) => y - x));
      for (const s of suggestions) expect(s.technician).toMatchObject({ kycStatus: 'APPROVED', active: true });
      expect(suggestions[0]?.reasons.some((r) => r.startsWith('Skilled in'))).toBe(true);

      const tech = await freeTechnician(store, a.booking);
      const scoreBefore = (await suggestTechnicians(store, b.booking)).find((s) => s.technician.id === tech.id)?.score;
      await assignTechnician(store, a.booking, tech, ADMIN_ACTOR, 'Picked by ops');
      expect(a.booking.timeline.at(-1)).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', note: 'Picked by ops' });
      await expectFail(assignTechnician(store, a.booking, tech, ADMIN_ACTOR), 409, 'ALREADY_ASSIGNED');

      // Same slot, other booking: the technician is now busy.
      const busy = await expectFail(assignTechnician(store, b.booking, tech, ADMIN_ACTOR), 409, 'TECHNICIAN_BUSY');
      expect(busy.message).toContain(a.booking.reference);
      const after = (await suggestTechnicians(store, b.booking)).find((s) => s.technician.id === tech.id);
      if (after) {
        expect(after.conflicts.some((c) => c.startsWith(`Busy with ${a.booking.reference}`))).toBe(true);
        if (scoreBefore !== undefined) expect(after.score).toBeLessThan(scoreBefore);
      }

      const notApproved = (await store.technicians.find({ kycStatus: { ne: 'APPROVED' } }, { limit: 1 }))[0];
      if (notApproved) await expectFail(assignTechnician(store, b.booking, notApproved, ADMIN_ACTOR), 409, 'TECHNICIAN_UNAVAILABLE');
    });
  });

  it('reassigns, unassigns and keeps load and job requests consistent', async () => {
    await scratch(async (store) => {
      const { booking } = await newBooking(store);
      const ranked = (await suggestTechnicians(store, booking)).filter((s) => !s.conflicts.some((c) => c.startsWith('Busy'))).map((s) => s.technician);
      const [first, second] = ranked as [Technician, Technician];
      const load = { first: first.currentLoad, second: second.currentLoad };

      await assignTechnician(store, booking, first, ADMIN_ACTOR);
      const request = await findOpenJobRequest(store, first.id, booking.id);
      expect(request).toMatchObject({ technicianId: first.id, status: 'OPEN', expectedEarnings: booking.commission?.technician });
      expect(await findOpenJobRequest(store, first.id, request?.id as string)).toBe(request);
      expect(await findOpenJobRequest(store, second.id, booking.id)).toBeUndefined();
      // Public shape: no storage-only fields, and the booking is a detached copy of the live one.
      const shown = await toJobRequest(store, request as NonNullable<typeof request>);
      expect(Object.keys(shown).sort()).toEqual(['booking', 'distanceKm', 'expectedEarnings', 'expiresAt', 'id']);
      expect(shown.booking).toEqual(booking);
      expect(shown.booking).not.toBe(booking);
      expect(new Date(shown.expiresAt).getTime()).toBeGreaterThan(Date.now());

      await assignTechnician(store, booking, second, ADMIN_ACTOR);
      expect(booking).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', technician: { id: second.id } });
      expect(booking.timeline.at(-1)).toMatchObject({ status: 'REASSIGNED', note: `Reassigned from ${first.name} to ${second.name}` });
      expect(first.currentLoad).toBe(load.first);
      expect(second.currentLoad).toBe(load.second + 1);
      expect(await openJobRequestsFor(store, first.id).then((l) => l.filter((r) => r.booking.id === booking.id))).toEqual([]);
      expect((await openJobRequestsFor(store, second.id)).filter((r) => r.booking.id === booking.id)).toHaveLength(1);

      await unassignTechnician(store, booking, ADMIN_ACTOR, 'Customer asked');
      expect(booking).toMatchObject({ status: 'CONFIRMED', technician: null });
      expect(booking.timeline.at(-1)?.note).toBe(`${second.name} unassigned: Customer asked`);
      expect(second.currentLoad).toBe(load.second);
      expect(await store.jobRequests.count({ bookingId: booking.id })).toBe(0);
    });
  });

  it('reschedules within the limits and frees a technician who is busy at the new time', async () => {
    await scratch(async (store) => {
      const { booking } = await newBooking(store);
      const oldStart = booking.scheduledStart;
      const target = await freeSlot(store);
      await rescheduleBooking(store, booking, target, CUSTOMER_ACTOR, undefined, { byCustomer: true });
      expect(booking.scheduledStart).not.toBe(oldStart);
      expect(booking.timeline.at(-1)).toMatchObject({ status: 'NOTE', title: 'Rescheduled' });
      expect(new Date(booking.canCancelUntil as string).getTime()).toBe(new Date(booking.scheduledStart).getTime() - 2 * 3_600_000);
      // rescheduleLimit is 1 for customers; admins are not limited
      await expectFail(rescheduleBooking(store, booking, await freeSlot(store), CUSTOMER_ACTOR, undefined, { byCustomer: true }), 409, 'RESCHEDULE_LIMIT');
      await rescheduleBooking(store, booking, await freeSlot(store), ADMIN_ACTOR, 'Ops change');

      // Technician conflict at the new time: back to CONFIRMED.
      const other = await newBooking(store);
      const tech = await freeTechnician(store, other.booking);
      await assignTechnician(store, other.booking, tech, ADMIN_ACTOR);
      const mine = await newBooking(store);
      await assignTechnician(store, mine.booking, tech, ADMIN_ACTOR);
      const load = tech.currentLoad;
      const otherStart = new Date(other.booking.scheduledStart);
      const clash = `slot_${dateKey(otherStart)}_${String(otherStart.getHours()).padStart(2, '0')}00`;
      await rescheduleBooking(store, mine.booking, clash, ADMIN_ACTOR);
      expect(mine.booking).toMatchObject({ status: 'CONFIRMED', technician: null, scheduledStart: other.booking.scheduledStart });
      expect(tech.currentLoad).toBe(load - 1);
      expect(await store.jobRequests.count({ bookingId: mine.booking.id })).toBe(0);
    });
  });
});

/* ------------------------------------------------------------------ payments, cancellation, refunds */
describe('payments, cancellation and refunds', () => {
  it('accepts an online payment only with a valid gateway signature for that booking', async () => {
    await scratch(async (store) => {
      const { booking } = await newBooking(store, { paymentMethod: 'UPI' });
      expect(booking).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });
      const order = await createBookingPayment(store, gateway, booking);
      expect(order).toMatchObject({ amount: booking.breakdown.total, key: gateway.publicKey });
      expect(await store.transactions.findOne({ gatewayRef: order.gatewayOrderId })).toMatchObject({ bookingId: booking.id, status: 'PENDING', type: 'PAYMENT', amount: booking.breakdown.total });

      const paymentId = 'pay_test_1';
      const good = { gatewayOrderId: order.gatewayOrderId, gatewayPaymentId: paymentId, signature: gateway.sign(order.gatewayOrderId, paymentId) };
      await expectFail(verifyBookingPayment(store, gateway, booking, { ...good, signature: 'forged' }), 422, 'PAYMENT_VERIFICATION_FAILED');
      await expectFail(verifyBookingPayment(store, gateway, booking, { gatewayPaymentId: paymentId }), 422, 'PAYMENT_VERIFICATION_FAILED');
      await expectFail(verifyBookingPayment(store, gateway, booking, { ...good, gatewayPaymentId: 'pay_other' }), 422, 'PAYMENT_VERIFICATION_FAILED');
      // A correctly signed payment for a different booking's gateway order does not pay this booking.
      const other = await newBooking(store, { paymentMethod: 'CARD' });
      const otherOrder = await createBookingPayment(store, gateway, other.booking);
      await expectFail(verifyBookingPayment(store, gateway, booking, { gatewayOrderId: otherOrder.gatewayOrderId, gatewayPaymentId: paymentId, signature: gateway.sign(otherOrder.gatewayOrderId, paymentId) }), 422, 'PAYMENT_VERIFICATION_FAILED');
      expect(booking.paymentStatus).toBe('PENDING');
      expect(booking.status).toBe('PENDING');

      // A second checkout attempt, then the first one is paid: the abandoned attempt is marked FAILED.
      const retry = await createBookingPayment(store, gateway, booking);
      const txn = await verifyBookingPayment(store, gateway, booking, good);
      expect(txn).toMatchObject({ status: 'SUCCESS', reference: paymentId, gatewayRef: paymentId, amount: booking.breakdown.total });
      expect(booking.paymentStatus).toBe('PAID');
      expect(booking.timeline.at(-1)).toMatchObject({ status: 'PAYMENT', title: 'Payment received' });
      expect((await store.transactions.findOne({ gatewayRef: retry.gatewayOrderId }))?.status).toBe('FAILED');
      // The same proof cannot be replayed.
      await expectFail(verifyBookingPayment(store, gateway, booking, good), 422, 'PAYMENT_VERIFICATION_FAILED');
      await confirmBooking(store, booking, SYSTEM_ACTOR);
      expect(booking.status).toBe('CONFIRMED');
      expect(await store.transactions.count({ bookingId: booking.id, type: 'PAYMENT', status: 'SUCCESS' })).toBe(1);
    });
  });

  it('cancels with a full refund inside the free window and a fee after it', async () => {
    await scratch(async (store) => {
      const settings = (await store.kv('settings')).booking;
      // Free cancellation
      const a = await newBooking(store, { paymentMethod: 'UPI' });
      const paidA = await payOnline(store, a.booking);
      await cancelBooking(store, a.booking, CUSTOMER_ACTOR, 'Change of plans', { refund: true, byCustomer: true });
      expect(a.booking).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'REFUND_PENDING' });
      expect(a.booking.timeline.map((e) => e.status).slice(-2)).toEqual(['CANCELLED', 'REFUND_PENDING']);
      expect(await store.transactions.findOne({ bookingId: a.booking.id, type: 'REFUND' })).toMatchObject({ amount: a.booking.breakdown.total, status: 'PENDING', gatewayRef: paidA.gatewayPaymentId });
      expect((await store.notifications.find({ owner: a.customer.id }))[0]?.body).toContain('Your refund is being processed.');

      // Late cancellation by the customer: fee applies
      const b = await newBooking(store, { paymentMethod: 'CARD' });
      await payOnline(store, b.booking);
      b.booking.canCancelUntil = new Date(Date.now() - 60_000).toISOString();
      await cancelBooking(store, b.booking, CUSTOMER_ACTOR, 'Change of plans', { refund: true, byCustomer: true });
      const fee = Math.round(b.booking.breakdown.total * settings.cancellationFeePercent / 100);
      expect(fee).toBeGreaterThan(0);
      expect(await store.transactions.findOne({ bookingId: b.booking.id, type: 'REFUND' })).toMatchObject({ amount: b.booking.breakdown.total - fee, status: 'PENDING' });
      expect(b.booking.cancellationReason).toBe('Change of plans');
      expect(b.booking.timeline.find((e) => e.status === 'CANCELLED')?.note).toBe(`Change of plans (late cancellation, ${settings.cancellationFeePercent}% fee applies)`);

      // An admin cancelling late does not charge the fee.
      const c = await newBooking(store, { paymentMethod: 'UPI' });
      await payOnline(store, c.booking);
      c.booking.canCancelUntil = new Date(Date.now() - 60_000).toISOString();
      await cancelBooking(store, c.booking, ADMIN_ACTOR, 'Technician unavailable', { refund: true, byCustomer: false });
      expect((await store.transactions.findOne({ bookingId: c.booking.id, type: 'REFUND' }))?.amount).toBe(c.booking.breakdown.total);

      // refund: false keeps the money and leaves the booking CANCELLED
      const d = await newBooking(store, { paymentMethod: 'UPI' });
      await payOnline(store, d.booking);
      await cancelBooking(store, d.booking, ADMIN_ACTOR, 'No refund', { refund: false, byCustomer: false });
      expect(d.booking).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAID' });
      await expectFail(cancelBooking(store, d.booking, ADMIN_ACTOR, 'again', { refund: false, byCustomer: false }), 409, 'INVALID_TRANSITION');
    });
  });

  it('blocks customer cancellation once the technician is on the way, and releases the technician otherwise', async () => {
    await scratch(async (store) => {
      const { booking } = await newBooking(store);
      const tech = await freeTechnician(store, booking);
      const load = tech.currentLoad;
      await assignTechnician(store, booking, tech, ADMIN_ACTOR);
      await transition(store, booking, 'TECHNICIAN_ACCEPTED', TECH_ACTOR);
      await transition(store, booking, 'ON_THE_WAY', TECH_ACTOR);
      booking.canCancelUntil = new Date(Date.now() - 60_000).toISOString();
      await expectFail(cancelBooking(store, booking, CUSTOMER_ACTOR, 'late', { refund: true, byCustomer: true }), 409, 'CANCELLATION_WINDOW_CLOSED');
      expect(booking.status).toBe('ON_THE_WAY');
      // Support can still cancel. Unpaid pay-after-service booking: nothing to refund.
      await cancelBooking(store, booking, ADMIN_ACTOR, 'Support cancelled', { refund: true, byCustomer: false });
      expect(booking).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAY_AFTER_SERVICE' });
      expect(tech.currentLoad).toBe(load);
      expect(await store.transactions.count({ bookingId: booking.id })).toBe(0);
      expect(await store.jobRequests.count({ bookingId: booking.id, status: 'OPEN' })).toBe(0);
    });
  });

  it('validates refunds', async () => {
    await scratch(async (store) => {
      const unpaid = await newBooking(store);
      await expectFail(refundBooking(store, unpaid.booking, 100, 'x', 'MANUAL', null, ADMIN_ACTOR), 409, 'INVALID_TRANSITION'); // still CONFIRMED
      await cancelBooking(store, unpaid.booking, ADMIN_ACTOR, 'x', { refund: false, byCustomer: false });
      await expectFail(refundBooking(store, unpaid.booking, 100, 'x', 'MANUAL', null, ADMIN_ACTOR), 409, 'NOT_REFUNDABLE');

      const paid = await newBooking(store, { paymentMethod: 'UPI' });
      await payOnline(store, paid.booking);
      await cancelBooking(store, paid.booking, ADMIN_ACTOR, 'x', { refund: false, byCustomer: false });
      await expectFail(refundBooking(store, paid.booking, 0, 'x', 'GATEWAY', null, ADMIN_ACTOR), 422, 'VALIDATION_ERROR');
      await expectFail(refundBooking(store, paid.booking, paid.booking.breakdown.total + 1, 'x', 'GATEWAY', null, ADMIN_ACTOR), 422, 'VALIDATION_ERROR');
      const txn = await refundBooking(store, paid.booking, 5000, 'Goodwill', 'MANUAL', 'UTR123', ADMIN_ACTOR);
      expect(txn).toMatchObject({ type: 'REFUND', status: 'PENDING', amount: 5000, reference: 'UTR123', gatewayRef: null });
      expect(paid.booking.timeline.at(-1)?.note).toBe('Goodwill · ₹50 via manual transfer');
      await expectFail(refundBooking(store, paid.booking, 5000, 'again', 'MANUAL', null, ADMIN_ACTOR), 409, 'INVALID_TRANSITION');
    });
  });

  it('refund-settlement job sends gateway refunds to the gateway and completes the booking', async () => {
    const refunds: { gatewayPaymentId: string; amount: number }[] = [];
    const realRefund = gateway.refund.bind(gateway);
    let mine = '';
    let failNext = true;
    // The seed also holds pending refunds; only the call for this test's payment is made to fail once.
    gateway.refund = async (input?: { gatewayPaymentId: string; amount: number }) => {
      const call = input as { gatewayPaymentId: string; amount: number };
      if (call.gatewayPaymentId === mine) {
        if (failNext) { failNext = false; throw new Error('gateway down'); }
        refunds.push(call);
      }
      return realRefund(input as { gatewayPaymentId: string; amount: number; reference: string });
    };
    try {
      const made = await tx(async (store) => {
        const online = await newBooking(store, { paymentMethod: 'UPI' });
        const { gatewayPaymentId } = await payOnline(store, online.booking);
        await cancelBooking(store, online.booking, CUSTOMER_ACTOR, 'Change of plans', { refund: true, byCustomer: true });
        // Cash-paid booking refunded manually by an admin.
        const cash = await newBooking(store);
        recordPayment(store, cash.booking, 'PAY_AFTER_SERVICE', null, TECH_ACTOR);
        await cancelBooking(store, cash.booking, ADMIN_ACTOR, 'Service not delivered', { refund: false, byCustomer: false });
        const manual = await refundBooking(store, cash.booking, cash.booking.breakdown.total, 'Cash returned', 'MANUAL', null, ADMIN_ACTOR);
        return { onlineId: online.booking.id, cashId: cash.booking.id, manualTxnId: manual.id, gatewayPaymentId, total: online.booking.breakdown.total, customerId: online.customer.id };
      });
      mine = made.gatewayPaymentId;

      // First run: the manual refund settles; the gateway call fails, so that refund stays pending.
      jobErrors.length = 0;
      await runJob(deps, refundSettlement);
      expect(jobErrors).toHaveLength(1);
      await scratch(async (store) => {
        expect(await store.bookings.get(made.cashId)).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
        expect(await store.transactions.get(made.manualTxnId)).toMatchObject({ status: 'SUCCESS', gatewayRef: null });
        expect(await store.bookings.get(made.onlineId)).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'REFUND_PENDING' });
        expect(await store.transactions.findOne({ bookingId: made.onlineId, type: 'REFUND' })).toMatchObject({ status: 'PENDING', gatewayRef: made.gatewayPaymentId });
      });

      // Second run: the gateway accepts it.
      await runJob(deps, refundSettlement);
      expect(refunds).toEqual([{ gatewayPaymentId: made.gatewayPaymentId, amount: made.total, reference: expect.any(String) }]);
      await scratch(async (store) => {
        const b = await store.bookings.get(made.onlineId) as Booking;
        expect(b).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
        expect(b.timeline.at(-1)).toMatchObject({ status: 'REFUNDED', note: 'Refund credited to original payment method', actor: SYSTEM_ACTOR });
        const refund = await store.transactions.findOne({ bookingId: made.onlineId, type: 'REFUND' });
        expect(refund?.status).toBe('SUCCESS');
        expect(refund?.gatewayRef).toMatch(/^rfnd_/);
        expect(await store.transactions.findOne({ bookingId: made.onlineId, type: 'PAYMENT', gatewayRef: made.gatewayPaymentId })).toMatchObject({ status: 'REFUNDED' });
        expect((await store.notifications.find({ owner: made.customerId }))[0]).toMatchObject({ title: 'Refund processed', type: 'PAYMENT' });
        expect(await store.transactions.count({ type: 'REFUND', status: 'PENDING', bookingId: [made.onlineId, made.cashId] })).toBe(0);
      });

      // Nothing left to do: a third run does not call the gateway again.
      await runJob(deps, refundSettlement);
      expect(refunds).toHaveLength(1);
    } finally {
      gateway.refund = realRefund;
    }
  });
});

/* ------------------------------------------------------------------ job request expiry */
describe('job request expiry', () => {
  it('registers the booking jobs', () => {
    expect(jobs.map((j) => j.name)).toEqual(expect.arrayContaining(['job-request-expiry', 'refund-settlement']));
  });

  it('unassigns the technician when the request times out, and leaves answered or live requests alone', async () => {
    const made = await tx(async (store) => {
      const expired = await newBooking(store);
      const techA = await freeTechnician(store, expired.booking);
      await assignTechnician(store, expired.booking, techA, ADMIN_ACTOR);
      const requestA = await findOpenJobRequest(store, techA.id, expired.booking.id);
      (requestA as { expiresAt: string }).expiresAt = new Date(Date.now() - 1000).toISOString();

      // A request the technician already accepted, with an old deadline: must not be touched.
      const accepted = await newBooking(store);
      const techB = await freeTechnician(store, accepted.booking);
      await assignTechnician(store, accepted.booking, techB, ADMIN_ACTOR);
      const requestB = await findOpenJobRequest(store, techB.id, accepted.booking.id);
      (requestB as { status: string }).status = 'ACCEPTED';
      (requestB as { expiresAt: string }).expiresAt = new Date(Date.now() - 1000).toISOString();
      await transition(store, accepted.booking, 'TECHNICIAN_ACCEPTED', TECH_ACTOR);

      // A request that still has time.
      const live = await newBooking(store);
      const techC = await freeTechnician(store, live.booking);
      await assignTechnician(store, live.booking, techC, ADMIN_ACTOR);

      // techA may also have been picked for the other two bookings, so read the load last.
      return { expiredId: expired.booking.id, techA: techA.id, techAName: techA.name, loadA: techA.currentLoad, requestA: requestA?.id as string, acceptedId: accepted.booking.id, techB: techB.id, liveId: live.booking.id, techC: techC.id };
    });

    await scratch(async (store) => {
      // Before the job runs an expired request is already hidden from the technician.
      expect((await openJobRequestsFor(store, made.techA)).some((r) => r.booking.id === made.expiredId)).toBe(false);
      expect((await openJobRequestsFor(store, made.techC)).some((r) => r.booking.id === made.liveId)).toBe(true);
    });

    await runJob(deps, jobRequestExpiry);

    await scratch(async (store) => {
      const b = await store.bookings.get(made.expiredId) as Booking;
      expect(b).toMatchObject({ status: 'CONFIRMED', technician: null });
      expect(b.timeline.at(-1)).toMatchObject({ status: 'CONFIRMED', actor: SYSTEM_ACTOR, note: `${made.techAName} unassigned: No response from technician` });
      expect((await store.technicians.get(made.techA))?.currentLoad).toBe(made.loadA - 1);
      expect((await store.jobRequests.get(made.requestA))?.status).toBe('EXPIRED');
      expect(await findOpenJobRequest(store, made.techA, made.expiredId)).toBeUndefined();

      expect(await store.bookings.get(made.acceptedId)).toMatchObject({ status: 'TECHNICIAN_ACCEPTED', technician: { id: made.techB } });
      expect(await store.bookings.get(made.liveId)).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', technician: { id: made.techC } });
      expect(await store.jobRequests.count({ status: 'OPEN', expiresAt: { lte: new Date() } })).toBe(0);
    });

    // Running again changes nothing.
    await runJob(deps, jobRequestExpiry);
    await scratch(async (store) => {
      expect((await store.bookings.get(made.expiredId) as Booking).timeline.filter((e) => e.note?.includes('No response')).length).toBe(1);
    });
  });
});

/* ------------------------------------------------------------------ ledger */
describe('ledger, earnings and payouts', () => {
  /** A seeded technician with ledger history, bank details and no payout in flight. */
  async function settledTechnician(store: AppStore): Promise<Technician> {
    for (const t of await store.technicians.find({ kycStatus: 'APPROVED', active: true })) {
      if (t.bank && (await lockedOf(store, t.id)) === 0 && (await ledgerOf(store, t.id)).length > 3) return t;
    }
    throw new Error('No suitable technician in the seed');
  }

  it('derives balance, available amount and the earnings summary from the ledger', async () => {
    await scratch(async (store) => {
      const tech = await settledTechnician(store);
      const ledger = await ledgerOf(store, tech.id);
      const balance = await balanceOf(store, tech.id);
      expect(ledger.map((e) => e.at)).toEqual([...ledger.map((e) => e.at)].sort());
      expect(balance).toBe(ledger.reduce((s, e) => s + e.amount, 0));
      expect(balance).toBe(ledger.at(-1)?.balanceAfter);
      expect(await availableOf(store, tech.id)).toBe(Math.max(0, balance));
      expect(await balanceOf(store, 'nobody')).toBe(0);

      const before = await earningsSummary(store, tech);
      expect(before).toMatchObject({ pending: 0, available: Math.max(0, balance) });
      const credit = await postLedger(store, tech.id, { type: 'CREDIT', description: 'Job test', amount: 100000.4 });
      expect(credit).toMatchObject({ amount: 100000, balanceAfter: balance + 100000 });
      await postLedger(store, tech.id, { type: 'COMMISSION', description: 'Commission test', amount: -20000 });
      await postLedger(store, tech.id, { type: 'INCENTIVE', description: 'Bonus', amount: 5000 });
      const after = await earningsSummary(store, tech);
      expect(after.today - before.today).toBe(85000);
      expect(after.week - before.week).toBe(85000);
      expect(after.month - before.month).toBe(85000);
      expect(after.commissionDeducted - before.commissionDeducted).toBe(20000);
      expect(after.incentives - before.incentives).toBe(5000);
      expect(after.available).toBe(Math.max(0, balance + 85000));
      expect(after.jobsCompleted).toBe(before.jobsCompleted);

      const week = await earningsSeries(store, tech, 'week');
      expect(week).toHaveLength(7);
      expect(week.at(-1)?.value).toBe(after.today);
      expect(await earningsSeries(store, tech, 'month')).toHaveLength(30);
      const day = await earningsSeries(store, tech, 'day');
      expect(day).toHaveLength(12);
      const hour = new Date().getHours();
      if (hour >= 8 && hour < 20) expect(day.reduce((s, p) => s + p.value, 0)).toBe(after.today);
    });
  });

  it('runs the payout lifecycle against the available balance', async () => {
    await scratch(async (store) => {
      const tech = await settledTechnician(store);
      const start = await balanceOf(store, tech.id);
      await postLedger(store, tech.id, { type: 'ADJUSTMENT', description: 'Top up for test', amount: 500000 - start });
      expect(await availableOf(store, tech.id)).toBe(500000);

      await expectFail(requestPayout(store, tech, Number.NaN), 422, 'VALIDATION_ERROR');
      expect((await expectFail(requestPayout(store, tech, 10000), 422, 'VALIDATION_ERROR')).message).toBe('Minimum payout is ₹500');
      expect((await expectFail(requestPayout(store, tech, 500001), 422, 'VALIDATION_ERROR')).message).toBe('You can withdraw up to ₹5,000');
      const noBank = { ...clone(tech), bank: null };
      await expectFail(requestPayout(store, noBank, 100000), 422, 'VALIDATION_ERROR');

      const payout = await requestPayout(store, tech, 200000);
      expect(payout).toMatchObject({ status: 'PENDING', amount: 200000, technician: { id: tech.id }, bankMasked: tech.bank?.accountNumberMasked });
      expect(await lockedOf(store, tech.id)).toBe(200000);
      expect(await availableOf(store, tech.id)).toBe(300000);
      expect(await earningsSummary(store, tech)).toMatchObject({ pending: 200000, available: 300000 });
      await expectFail(requestPayout(store, tech, 100000), 409, 'PAYOUT_ALREADY_PENDING');

      await expectFail(markPayoutPaid(store, payout, 'UTR1', ''), 409, 'INVALID_TRANSITION'); // must be approved first
      approvePayout(store, payout);
      expect(() => approvePayout(store, payout)).toThrow(ApiFailure);
      await expectFail(markPayoutPaid(store, payout, '  ', ''), 422, 'VALIDATION_ERROR');
      await markPayoutPaid(store, payout, 'UTR123456', '');
      expect(payout).toMatchObject({ status: 'PAID', reference: 'UTR123456' });
      await expectFail(markPayoutPaid(store, payout, 'UTR123456', ''), 409, 'ALREADY_PAID');
      expect(await balanceOf(store, tech.id)).toBe(300000);
      expect(await lockedOf(store, tech.id)).toBe(0);
      expect(await availableOf(store, tech.id)).toBe(300000);
      expect((await ledgerOf(store, tech.id)).at(-1)).toMatchObject({ type: 'PAYOUT', amount: -200000, balanceAfter: 300000, description: 'Payout UTR123456' });
      expect((await store.notifications.find({ owner: tech.id }, { limit: 1 }))[0]?.title).toBe('Payout transferred');

      // A rejected payout releases the locked amount.
      const second = await requestPayout(store, tech, 100000);
      await expectFail(() => rejectPayout(store, second, ' '), 422, 'VALIDATION_ERROR');
      rejectPayout(store, second, 'Bank details mismatch');
      expect(second).toMatchObject({ status: 'REJECTED', reason: 'Bank details mismatch' });
      expect(await availableOf(store, tech.id)).toBe(300000);
    });
  });
});

/* ------------------------------------------------------------------ shop */
describe('shop', () => {
  async function stocked(store: AppStore, min = 10) {
    const products = (await store.products.find({ active: true })).filter((p) => p.stock >= min).sort((a, b) => a.price - b.price);
    return products;
  }

  it('prices the cart with delivery and enforces stock when adding items', async () => {
    expect(deliveryFor(0)).toBe(0);
    expect(deliveryFor(49899)).toBe(4900);
    expect(deliveryFor(49900)).toBe(0);
    await scratch(async (store) => {
      const { customer } = await newCustomer(store);
      const [cheap] = await stocked(store);
      const product = await findProduct(store, cheap?.slug as string);
      expect(product).toBe(await findProduct(store, product.id));
      await expectFail(findProduct(store, 'nope'), 404, 'NOT_FOUND');

      const cart = await shopCartOf(store, customer);
      expect(cart).toEqual({ items: [], subtotal: 0, delivery: 0, discount: 0, total: 0, couponCode: null });
      await setShopCartItem(store, cart, product, 2);
      const subtotal = product.price * 2;
      expect(cart).toMatchObject({ subtotal, delivery: deliveryFor(subtotal), discount: 0, total: subtotal + deliveryFor(subtotal) });
      expect(cart.items[0]).toMatchObject({ productId: product.id, quantity: 2, unitPrice: product.price, stock: product.stock });
      expect(await shopCartOf(store, customer)).toBe(cart);

      const e = await expectFail(setShopCartItem(store, cart, product, product.stock + 1), 409, 'OUT_OF_STOCK');
      expect(e.message).toBe(`Only ${product.stock} of ${product.name} left in stock`);
      expect(cart.items[0]?.quantity).toBe(2);

      // Catalogue changes show up on the next recalculation.
      product.price += 1000;
      await recalcShopCart(store, cart);
      expect(cart.subtotal).toBe(subtotal + 2000);
      await setShopCartItem(store, cart, product, 0);
      expect(cart).toMatchObject({ items: [], total: 0 });
      product.active = false;
      await expectFail(setShopCartItem(store, cart, product, 1), 422, 'VALIDATION_ERROR');
    });
  });

  it('checks out: decrements stock, numbers the order, empties the cart; cancelling restocks', async () => {
    await scratch(async (store) => {
      const { customer, address } = await newCustomer(store);
      const [p1, p2] = await stocked(store) as [Awaited<ReturnType<typeof findProduct>>, Awaited<ReturnType<typeof findProduct>>];
      const stock = { p1: p1.stock, p2: p2.stock };
      const history = await store.stockHistory.count({ owner: p1.id });
      const seededOrders = await store.orders.count();
      await expectFail(checkout(store, { customer, cart: await shopCartOf(store, customer), address, paymentMethod: 'PAY_AFTER_SERVICE' }, gateway), 422, 'VALIDATION_ERROR');

      const cart = await shopCartOf(store, customer);
      await setShopCartItem(store, cart, p1, 3);
      await setShopCartItem(store, cart, p2, 1);
      const expected = { subtotal: cart.subtotal, delivery: cart.delivery, total: cart.total };
      const { order, payment } = await checkout(store, { customer, cart, address, paymentMethod: 'PAY_AFTER_SERVICE' }, gateway);
      expect(payment).toBeUndefined();
      expect(order).toMatchObject({ reference: `FO-${5001 + seededOrders}`, status: 'PLACED', paymentStatus: 'PAY_AFTER_SERVICE', ...expected });
      expect(order.items.map((i) => [i.productId, i.quantity])).toEqual([[p1.id, 3], [p2.id, 1]]);
      expect(p1.stock).toBe(stock.p1 - 3);
      expect(p2.stock).toBe(stock.p2 - 1);
      expect(await store.stockHistory.count({ owner: p1.id })).toBe(history + 1);
      expect((await store.stockHistory.find({ owner: p1.id }, { sort: 'at:desc', limit: 1 }))[0]).toMatchObject({ delta: -3, reason: 'Order placed', balance: stock.p1 - 3, by: customer.name });
      expect(customer.ordersCount).toBe(1);
      expect((await shopCartOf(store, customer)).items).toEqual([]);
      expect(await findOrder(store, order.reference)).toBe(order);

      // Next order gets the next reference.
      await setShopCartItem(store, await shopCartOf(store, customer), p2, 1);
      const next = await checkout(store, { customer, cart: await shopCartOf(store, customer), address, paymentMethod: 'PAY_AFTER_SERVICE' }, gateway);
      expect(next.order.reference).toBe(`FO-${5002 + seededOrders}`);

      // Status machine and cash on delivery.
      await expectFail(transitionOrder(store, order, 'DELIVERED'), 409, 'INVALID_TRANSITION');
      await cancelOrder(store, next.order, 'Changed my mind', true, customer.name);
      expect(next.order).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAY_AFTER_SERVICE' }); // nothing was paid, nothing to refund
      expect(p2.stock).toBe(stock.p2 - 1);
      for (const s of ['CONFIRMED', 'PACKED', 'SHIPPED'] as const) await transitionOrder(store, order, s);
      expect(order.trackingRef).toMatch(/^DLV\d{9}$/);
      await expectFail(cancelOrder(store, order, 'too late', true, 'Admin'), 409, 'INVALID_TRANSITION');
      await transitionOrder(store, order, 'OUT_FOR_DELIVERY');
      await transitionOrder(store, order, 'DELIVERED');
      expect(order).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID' });
      expect(customer.totalSpent).toBe(order.total);
      expect(await store.transactions.findOne({ orderId: order.id })).toMatchObject({ type: 'PAYMENT', status: 'SUCCESS', method: 'PAY_AFTER_SERVICE', amount: order.total });
    });
  });

  it('refuses checkout when stock ran out after the item was added, without touching stock', async () => {
    await scratch(async (store) => {
      const { customer, address } = await newCustomer(store);
      const [p1, p2] = await stocked(store) as [Awaited<ReturnType<typeof findProduct>>, Awaited<ReturnType<typeof findProduct>>];
      const cart = await shopCartOf(store, customer);
      await setShopCartItem(store, cart, p1, 2);
      await setShopCartItem(store, cart, p2, 5);
      const p1Stock = p1.stock;
      adjustStock(store, p2, -(p2.stock - 4), 'Sold elsewhere', 'System'); // 4 left, 5 wanted
      const e = await expectFail(checkout(store, { customer, cart, address, paymentMethod: 'PAY_AFTER_SERVICE' }, gateway), 409, 'OUT_OF_STOCK');
      expect(e.details?.items).toEqual([`${p2.name}: only 4 left`]);
      expect(p1.stock).toBe(p1Stock);
      expect(p2.stock).toBe(4);
      expect(await store.orders.count({ customerId: customer.id })).toBe(0);
      expect(() => adjustStock(store, p2, -5, 'Too many', 'System')).toThrow(ApiFailure);
      expect(p2.stock).toBe(4);
    });
  });

  it('pays an order through the gateway and refunds it on cancellation', async () => {
    const made = await tx(async (store) => {
      const { customer, address } = await newCustomer(store);
      const [p1] = await stocked(store) as [Awaited<ReturnType<typeof findProduct>>];
      const stockBefore = p1.stock;
      await setShopCartItem(store, await shopCartOf(store, customer), p1, 2);
      const { order, payment } = await checkout(store, { customer, cart: await shopCartOf(store, customer), address, paymentMethod: 'UPI' }, gateway);
      expect(order.paymentStatus).toBe('PENDING');
      expect(payment).toMatchObject({ amount: order.total, key: gateway.publicKey });
      const gatewayOrderId = payment?.gatewayOrderId as string;
      await expectFail(verifyOrderPayment(store, gateway, order, { gatewayOrderId, gatewayPaymentId: 'pay_shop_1', signature: 'bad' }), 422, 'PAYMENT_VERIFICATION_FAILED');
      expect(order.paymentStatus).toBe('PENDING');
      await verifyOrderPayment(store, gateway, order, { gatewayOrderId, gatewayPaymentId: 'pay_shop_1', signature: gateway.sign(gatewayOrderId, 'pay_shop_1') });
      expect(order).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });

      await cancelOrder(store, order, 'Ordered by mistake', true, customer.name);
      expect(order).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
      expect(order.timeline.map((t) => t.status)).toEqual(['PLACED', 'CONFIRMED', 'CANCELLED', 'REFUNDED']);
      expect(p1.stock).toBe(stockBefore);
      expect(await store.transactions.findOne({ orderId: order.id, type: 'PAYMENT' })).toMatchObject({ status: 'REFUNDED', gatewayRef: 'pay_shop_1' });
      expect(await store.transactions.findOne({ orderId: order.id, type: 'REFUND' })).toMatchObject({ status: 'PENDING', amount: order.total, gatewayRef: 'pay_shop_1' });
      return { orderId: order.id };
    });
    await runJob(deps, refundSettlement);
    await scratch(async (store) => {
      const refund = await store.transactions.findOne({ orderId: made.orderId, type: 'REFUND' });
      expect(refund?.status).toBe('SUCCESS');
      expect(refund?.gatewayRef).toMatch(/^rfnd_/);
    });
  });
});

describe('constants', () => {
  it('keeps the status groups used by the handlers', () => {
    expect(ACTIVE_STATUSES).toEqual(['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS']);
  });
});
