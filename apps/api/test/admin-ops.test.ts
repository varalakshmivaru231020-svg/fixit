import type { Address, Api, Booking, Customer, DashboardMetrics, Technician } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ASSIGNED_STATUSES, recordPayment, slotsFor } from '../src/domain/bookings';
import { addDays, clone, dateKey, monthKey, parseDate, uid, weekKey } from '../src/http/util';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, startTestServer, type TestServer } from './helpers';

let s: TestServer;
let superAdmin: Api;
let admin: Api; // ADMIN: every permission used here
let bookingMgr: Api; // BOOKING_MANAGER: bookings view/create/edit/export, customers:view, technicians:view
let techMgr: Api; // TECHNICIAN_MANAGER: technicians view/create/edit/approve, bookings:view, no customers
let finance: Api; // FINANCE_MANAGER: payments:edit, bookings:view, technicians:view, no customers
let support: Api; // CUSTOMER_SUPPORT: view only

/** Direct store access to arrange and inspect data. */
async function withStore<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}
const audited = async (entityType: string, action: string, entityId?: string) => {
  const logs = await admin.admin.roles.auditLogs({ entityType, pageSize: 200 });
  return logs.items.some((l) => l.action === action && (entityId === undefined || l.entityId === entityId));
};
const ids = (list: { id: string }[]) => list.map((x) => x.id);
/** Calls started together are awaited one by one; this keeps a later rejection from being reported as unhandled meanwhile. */
function started<T extends Promise<unknown>>(calls: T[]): T[] { for (const c of calls) c.catch(() => undefined); return calls; }
const sorted = (list: string[]) => [...list].sort();

let phoneSeq = 0;
/** A brand-new active customer with one address. */
async function newCustomer(): Promise<{ customer: Customer; address: Address }> {
  return withStore(async (store) => {
    const template = (await store.customers.find({ status: 'ACTIVE' }, { limit: 1 }))[0] as Customer;
    const customer = store.customers.add({ ...clone(template), id: uid('cus'), name: `Ops Test ${phoneSeq}`, phone: `90011${String(10000 + phoneSeq++)}`, bookingsCount: 0, ordersCount: 0, totalSpent: 0 });
    const area = (await store.areas.find({ active: true }, { limit: 1 }))[0];
    const address: Address = { id: uid('addr'), label: 'Home', contactName: customer.name, contactPhone: customer.phone, line1: '1 Test Street', area: area?.name ?? 'Jayanagar', city: 'Bengaluru', state: 'Karnataka', pincode: area?.pincodes[0] ?? '560011', isDefault: true };
    store.addresses.add(address, { owner: customer.id });
    return { customer, address };
  });
}
let slotCursor = 0;
/** An available slot id 2..6 days ahead; each call returns a different one. */
async function freeSlot(): Promise<string> {
  return withStore(async (store) => {
    for (let i = 0; i < 60; i++) {
      const n = slotCursor++;
      const day = dateKey(addDays(new Date(), 2 + (n % 5)));
      const slots = (await slotsFor(store, day)).filter((x) => x.available);
      const slot = slots[Math.floor(n / 5) % Math.max(1, slots.length)];
      if (slot) return slot.id;
    }
    throw new Error('No free slot found');
  });
}
let serviceId = '';
/** A booking created through the admin API for a fresh customer (auto-assignment is off in this file). */
async function newBooking(paymentMethod: Booking['paymentMethod'] = 'PAY_AFTER_SERVICE'): Promise<Booking> {
  const { customer, address } = await newCustomer();
  return admin.admin.bookings.create({ customerId: customer.id, items: [{ serviceId, optionIds: [], quantity: 1 }], addressId: address.id, slotId: await freeSlot(), paymentMethod });
}
/** A prepaid booking whose payment has been captured. */
async function paidBooking(): Promise<Booking> {
  const b = await newBooking('UPI');
  await withStore(async (store) => { recordPayment(store, (await store.bookings.get(b.id)) as Booking, 'UPI', null, { type: 'ADMIN', name: 'Test' }); });
  return admin.admin.bookings.get(b.id);
}
async function freeTechnicians(bookingId: string): Promise<Technician[]> {
  return (await admin.admin.bookings.suggestions(bookingId)).filter((x) => !x.conflicts.some((c) => c.startsWith('Busy'))).map((x) => x.technician);
}
const openRequests = (bookingId: string) => withStore((store) => store.jobRequests.find({ bookingId, status: 'OPEN' }));

beforeAll(async () => {
  s = await startTestServer();
  superAdmin = await s.admin('super_admin');
  admin = await s.admin();
  bookingMgr = await s.admin('booking_manager');
  techMgr = await s.admin('technician_manager');
  finance = await s.admin('finance_manager');
  support = await s.admin('customer_support');
  await withStore(async (store) => {
    (await store.kv('settings')).booking.autoAssign = false;
    serviceId = ((await store.services.get('svc_split_ac_service')) ?? (await store.services.find({ active: true }, { limit: 1 }))[0])!.id;
  });
});
afterAll(async () => { await s.close(); });

/* ------------------------------------------------------------------ dashboard */
describe('admin dashboard', () => {
  it('returns metrics that match the stored data', async () => {
    const m = await support.admin.dashboard.metrics();
    const keys: (keyof DashboardMetrics)[] = [
      'customers', 'technicians', 'activeTechnicians', 'onlineTechnicians', 'pendingApprovals', 'bookingsTotal', 'bookingsToday', 'bookingsTodayDelta', 'unassignedBookings',
      'pendingBookings', 'completedBookings', 'cancelledBookings', 'revenueToday', 'revenueMonth', 'commissionToday', 'commissionMonth', 'technicianEarningsMonth',
      'pendingPayouts', 'pendingPayoutCount', 'products', 'lowStockProducts', 'productSalesToday', 'ordersToday',
    ];
    expect(sorted(Object.keys(m))).toEqual(sorted(keys));
    for (const k of keys) expect(typeof m[k], k).toBe('number');

    // The mock's in-memory computation, repeated here over everything in the store.
    const d = await withStore(async (store) => ({
      bookings: await store.bookings.all(), technicians: await store.technicians.all(), customers: await store.customers.count(),
      payouts: await store.payouts.all(), products: await store.products.all(), orders: await store.orders.all(),
    }));
    const today = dateKey(new Date());
    const yesterday = dateKey(addDays(new Date(), -1));
    const month = monthKey(new Date());
    const completed = d.bookings.filter((b) => b.status === 'COMPLETED');
    const doneToday = completed.filter((b) => dateKey(b.scheduledEnd) === today);
    const doneMonth = completed.filter((b) => monthKey(b.scheduledEnd) === month);
    const sum = (list: Booking[], f: (b: Booking) => number) => list.reduce((t, b) => t + f(b), 0);
    const pending = d.payouts.filter((p) => p.status === 'PENDING');
    const ordersToday = d.orders.filter((o) => dateKey(o.createdAt) === today && o.status !== 'CANCELLED');
    const scheduledOn = (key: string) => d.bookings.filter((b) => dateKey(b.scheduledStart) === key).length;
    expect(m).toEqual({
      customers: d.customers, technicians: d.technicians.length,
      activeTechnicians: d.technicians.filter((t) => t.kycStatus === 'APPROVED' && t.active).length,
      onlineTechnicians: d.technicians.filter((t) => t.online).length,
      pendingApprovals: d.technicians.filter((t) => t.kycStatus === 'SUBMITTED' || t.kycStatus === 'UNDER_REVIEW').length,
      bookingsTotal: d.bookings.length, bookingsToday: scheduledOn(today), bookingsTodayDelta: scheduledOn(today) - scheduledOn(yesterday),
      unassignedBookings: d.bookings.filter((b) => ['PENDING', 'CONFIRMED'].includes(b.status) && !b.technician).length,
      pendingBookings: d.bookings.filter((b) => b.status === 'PENDING').length,
      completedBookings: completed.length,
      cancelledBookings: d.bookings.filter((b) => ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(b.status)).length,
      revenueToday: sum(doneToday, (b) => b.breakdown.total), revenueMonth: sum(doneMonth, (b) => b.breakdown.total),
      commissionToday: sum(doneToday, (b) => b.commission?.platform ?? 0), commissionMonth: sum(doneMonth, (b) => b.commission?.platform ?? 0),
      technicianEarningsMonth: sum(doneMonth, (b) => b.commission?.technician ?? 0),
      pendingPayouts: pending.reduce((t, p) => t + p.amount, 0), pendingPayoutCount: pending.length,
      products: d.products.length, lowStockProducts: d.products.filter((p) => p.active && p.stock <= p.lowStockThreshold).length,
      productSalesToday: ordersToday.reduce((t, o) => t + o.total, 0), ordersToday: ordersToday.length,
    } satisfies DashboardMetrics);
    // The seed must actually exercise the aggregates, or the comparison above proves little.
    expect(m.completedBookings).toBeGreaterThan(0);
    expect(m.bookingsTotal).toBeGreaterThan(m.completedBookings);
  });

  it('returns booking and revenue series bucketed like the mock', async () => {
    const bookings = await withStore((store) => store.bookings.all());
    const bucketKey = (range: 'daily' | 'weekly' | 'monthly', at: string | Date) => (range === 'daily' ? dateKey(at) : range === 'weekly' ? weekKey(at) : `${monthKey(at)}-01`);

    for (const range of ['daily', 'weekly', 'monthly'] as const) {
      const points = await support.admin.dashboard.bookingsSeries(range);
      const expected = new Map(points.map((p) => [bucketKey(range, p.date), { value: 0, secondary: 0 }]));
      expect(expected.size).toBe(points.length); // one point per bucket
      for (const b of bookings) {
        const e = expected.get(bucketKey(range, b.createdAt));
        if (e) { e.value += 1; e.secondary += b.status === 'COMPLETED' ? 1 : 0; }
      }
      for (const p of points) expect({ value: p.value, secondary: p.secondary }, `${range} ${p.date}`).toEqual(expected.get(bucketKey(range, p.date)));
      expect(points.reduce((t, p) => t + p.value, 0), range).toBeGreaterThan(0);
    }
    expect(await support.admin.dashboard.bookingsSeries('daily')).toHaveLength(30);
    expect(bucketKey('daily', (await support.admin.dashboard.bookingsSeries('daily')).at(-1)!.date)).toBe(dateKey(new Date()));

    const revenue = await support.admin.dashboard.revenueSeries('monthly');
    const expected = new Map(revenue.map((p) => [bucketKey('monthly', p.date), { value: 0, secondary: 0 }]));
    for (const b of bookings) {
      const e = b.status === 'COMPLETED' ? expected.get(bucketKey('monthly', b.scheduledEnd)) : undefined;
      if (e) { e.value += b.breakdown.total; e.secondary += b.commission?.platform ?? 0; }
    }
    for (const p of revenue) expect({ value: p.value, secondary: p.secondary }, p.date).toEqual(expected.get(bucketKey('monthly', p.date)));
    expect(revenue.reduce((t, p) => t + p.value, 0)).toBeGreaterThan(0);

    // An explicit range: one point per day, both ends included.
    const from = dateKey(addDays(new Date(), -6));
    const week = await support.admin.dashboard.bookingsSeries('daily', from, dateKey(new Date()));
    expect(week).toHaveLength(7);
    expect(dateKey(week[0]!.date)).toBe(from);
    expect(await support.admin.dashboard.bookingsSeries('daily', '2030-01-10', '2030-01-01')).toEqual([]);
    await expectHttpError(support.admin.dashboard.bookingsSeries('daily', '1990-01-01'), 422);
  });

  it('returns category performance, recent bookings, pending approvals and payment stats', async () => {
    const d = await withStore(async (store) => ({ bookings: await store.bookings.all(), services: await store.services.all(), categories: await store.categories.all(), transactions: await store.transactions.all() }));
    const categoryOf = (b: Booking) => b.items.map((i) => d.services.find((x) => x.id === i.serviceId)?.categoryId);
    const from = dateKey(addDays(new Date(), -30));
    const to = dateKey(new Date());
    const inRange = (at: string, lo?: string, hi?: string) => (!lo || new Date(at) >= parseDate(lo, new Date(0))) && (!hi || new Date(at).getTime() < addDays(parseDate(hi, new Date()), 1).getTime());

    for (const [lo, hi] of [[undefined, undefined], [from, to]] as const) {
      const perf = await support.admin.dashboard.categoryPerformance(lo, hi);
      expect(sorted(perf.map((p) => p.categoryId))).toEqual(sorted(ids(d.categories)));
      for (const p of perf) {
        const list = d.bookings.filter((b) => inRange(b.scheduledStart, lo, hi) && categoryOf(b).includes(p.categoryId));
        const done = list.filter((b) => b.status === 'COMPLETED');
        const cancelled = list.filter((b) => ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(b.status));
        expect(p, p.name).toEqual({
          categoryId: p.categoryId, name: d.categories.find((c) => c.id === p.categoryId)!.name, bookings: list.length, revenue: done.reduce((t, b) => t + b.breakdown.total, 0),
          completionRate: done.length + cancelled.length ? Math.round((done.length / (done.length + cancelled.length)) * 1000) / 10 : 0,
        });
      }
      expect(perf.map((p) => p.revenue)).toEqual([...perf.map((p) => p.revenue)].sort((a, z) => z - a));
      expect(perf.some((p) => p.bookings > 0)).toBe(true);
    }

    const recent = await support.admin.dashboard.recentBookings();
    expect(recent).toHaveLength(10);
    expect(recent.map((b) => b.createdAt)).toEqual([...d.bookings].map((b) => b.createdAt).sort((a, z) => new Date(z).getTime() - new Date(a).getTime()).slice(0, 10));

    const pending = await support.admin.dashboard.pendingApprovals();
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.every((t) => t.kycStatus === 'SUBMITTED' || t.kycStatus === 'UNDER_REVIEW')).toBe(true);

    const stats = await support.admin.dashboard.paymentStats();
    const paid = d.transactions.filter((t) => t.type === 'PAYMENT' && t.status === 'SUCCESS');
    expect(stats.length).toBeGreaterThan(0);
    expect(sorted(stats.map((x) => x.method))).toEqual(sorted([...new Set(paid.map((t) => t.method))]));
    for (const x of stats) {
      const mine = paid.filter((t) => t.method === x.method);
      expect(x).toEqual({ method: x.method, count: mine.length, amount: mine.reduce((t, p) => t + p.amount, 0) });
    }
    expect(stats.map((x) => x.amount)).toEqual([...stats.map((x) => x.amount)].sort((a, z) => z - a));
    const ranged = await support.admin.dashboard.paymentStats(from, to);
    expect(ranged.reduce((t, x) => t + x.count, 0)).toBe(paid.filter((t) => inRange(t.createdAt, from, to)).length);
  });
});

/* ------------------------------------------------------------------ bookings: reading */
describe('admin bookings list and detail', () => {
  let all: Booking[];
  beforeAll(async () => { all = await withStore((store) => store.bookings.all()); });
  const listAll = async (params: Parameters<Api['admin']['bookings']['list']>[0]) => admin.admin.bookings.list({ pageSize: 200, ...params });

  it('paginates in SQL', async () => {
    const p1 = await support.admin.bookings.list({ pageSize: 7 });
    expect(p1).toMatchObject({ page: 1, pageSize: 7, total: all.length });
    expect(p1.items).toHaveLength(7);
    const p2 = await support.admin.bookings.list({ pageSize: 7, page: 2 });
    expect(p2.items).toHaveLength(7);
    expect(p2.items.some((b) => ids(p1.items).includes(b.id))).toBe(false);
    expect((await support.admin.bookings.list({ pageSize: 7, page: 9999 })).items).toEqual([]);
  });

  it('filters by status, including the unassigned pseudo-status', async () => {
    const completed = await listAll({ status: 'COMPLETED' });
    expect(completed.total).toBe(all.filter((b) => b.status === 'COMPLETED').length);
    expect(completed.total).toBeGreaterThan(0);
    expect(completed.items.every((b) => b.status === 'COMPLETED')).toBe(true);

    const unassigned = await listAll({ status: 'unassigned' });
    const expected = all.filter((b) => ['PENDING', 'CONFIRMED'].includes(b.status) && !b.technician);
    expect(unassigned.total).toBe(expected.length);
    expect(sorted(ids(unassigned.items))).toEqual(sorted(ids(expected)));
    expect(unassigned.items.every((b) => !b.technician)).toBe(true);
  });

  it('filters by payment status, technician, customer, category and date range', async () => {
    const paid = await listAll({ paymentStatus: 'PAID' });
    expect(paid.total).toBe(all.filter((b) => b.paymentStatus === 'PAID').length);
    expect(paid.total).toBeGreaterThan(0);

    const techId = all.find((b) => b.technician)!.technician!.id;
    const byTech = await listAll({ technicianId: techId });
    expect(sorted(ids(byTech.items))).toEqual(sorted(ids(all.filter((b) => b.technician?.id === techId))));
    expect((await listAll({ technicianId: techId, status: 'unassigned' })).total).toBe(0);

    const customerId = all[0]!.customer.id;
    const byCustomer = await admin.admin.bookings.list({ pageSize: 200, customerId } as Parameters<Api['admin']['bookings']['list']>[0]);
    expect(sorted(ids(byCustomer.items))).toEqual(sorted(ids(all.filter((b) => b.customer.id === customerId))));

    const services = await withStore((store) => store.services.all());
    const categoryId = services.find((x) => x.id === all[0]!.items[0]!.serviceId)!.categoryId;
    const inCategory = all.filter((b) => b.items.some((i) => services.find((x) => x.id === i.serviceId)?.categoryId === categoryId));
    const byCategory = await listAll({ categoryId });
    expect(byCategory.total).toBe(inCategory.length);
    expect(byCategory.total).toBeLessThan(all.length);
    expect((await listAll({ categoryId: 'cat_nothing' })).total).toBe(0);

    const day = dateKey(all.find((b) => b.status === 'COMPLETED')!.scheduledStart);
    const onDay = await listAll({ from: day, to: day });
    expect(sorted(ids(onDay.items))).toEqual(sorted(ids(all.filter((b) => dateKey(b.scheduledStart) === day))));
    expect((await listAll({ from: day })).total).toBe(all.filter((b) => new Date(b.scheduledStart) >= parseDate(day, new Date())).length);

    // Filters combine.
    const combo = await listAll({ status: 'COMPLETED', paymentStatus: 'PAID', from: day, to: day });
    expect(combo.total).toBe(all.filter((b) => b.status === 'COMPLETED' && b.paymentStatus === 'PAID' && dateKey(b.scheduledStart) === day).length);
  });

  it('searches and returns one booking by id or reference', async () => {
    const target = all[3]!;
    const found = await support.admin.bookings.list({ q: target.reference });
    expect(ids(found.items)).toContain(target.id);
    expect(await support.admin.bookings.get(target.id)).toMatchObject({ id: target.id, reference: target.reference, customer: { id: target.customer.id }, breakdown: { total: target.breakdown.total } });
    expect((await support.admin.bookings.get(target.reference)).id).toBe(target.id);
    await expectHttpError(support.admin.bookings.get('bk_missing'), 404, 'NOT_FOUND');
  });

  it('returns an invoice link and a downloadable export of the filtered list', async () => {
    const done = all.find((b) => b.status === 'COMPLETED' && b.invoiceUrl)!;
    expect(await support.admin.bookings.invoice(done.id)).toEqual({ url: done.invoiceUrl });
    const open = all.find((b) => !b.invoiceUrl)!;
    expect((await support.admin.bookings.invoice(open.id)).url).toContain(open.id);

    const { url } = await bookingMgr.admin.bookings.export({ status: 'COMPLETED' });
    const link = new URL(url);
    expect(link.pathname).toMatch(/\/api\/v1\/files\/exports\/bookings-.+\.csv$/);
    const res = await fetch(`${new URL(s.baseUrl).origin}${link.pathname}${link.search}`);
    expect(res.status).toBe(200);
    const lines = (await res.text()).split('\r\n');
    expect(lines[0]).toContain('Reference,Status,Payment status');
    expect(lines).toHaveLength(all.filter((b) => b.status === 'COMPLETED').length + 1);
    expect(lines.slice(1).every((l) => l.includes(',COMPLETED,'))).toBe(true);
    expect(lines.some((l) => l.startsWith(`${done.reference},`))).toBe(true);
    expect((await fetch(`${new URL(s.baseUrl).origin}${link.pathname}?expires=1&sig=x`)).status).toBe(403);
    expect(await audited('Booking', 'booking.export')).toBe(true);
    await expectHttpError(support.admin.bookings.export({}), 403);
  });
});

/* ------------------------------------------------------------------ bookings: changing */
describe('admin bookings workflow', () => {
  it('creates a confirmed booking for a customer', async () => {
    const { customer, address } = await newCustomer();
    const slotId = await freeSlot();
    const b = await bookingMgr.admin.bookings.create({ customerId: customer.id, items: [{ serviceId, optionIds: [], quantity: 2 }], addressId: address.id, slotId, paymentMethod: 'PAY_AFTER_SERVICE', instructions: 'Ring twice' });
    expect(b).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAY_AFTER_SERVICE', paymentMethod: 'PAY_AFTER_SERVICE', technician: null, instructions: 'Ring twice', customer: { id: customer.id }, address: { id: address.id } });
    expect(b.reference).toMatch(/^FX-\d+$/);
    expect(b.items).toMatchObject([{ serviceId, quantity: 2 }]);
    expect(b.breakdown.total).toBeGreaterThan(0);
    expect(b.timeline.map((e) => e.status)).toEqual(['PENDING', 'CONFIRMED']);
    expect((await admin.admin.bookings.get(b.id)).status).toBe('CONFIRMED');
    expect((await admin.admin.customers.get(customer.id)).bookingsCount).toBe(1);
    expect(await audited('Booking', 'booking.create', b.id)).toBe(true);

    // Prepaid: confirmed by the admin with the payment still pending (behaviour kept from the mock).
    const prepaid = await bookingMgr.admin.bookings.create({ customerId: customer.id, items: [{ serviceId, optionIds: [], quantity: 1 }], addressId: address.id, slotId: await freeSlot(), paymentMethod: 'UPI' });
    expect(prepaid).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PENDING' });
    expect(prepaid.timeline.at(-1)).toMatchObject({ status: 'CONFIRMED', note: 'Created by admin', actor: { type: 'ADMIN' } });
  });

  it('validates a new booking', async () => {
    const { customer, address } = await newCustomer();
    const other = await newCustomer();
    const base = { customerId: customer.id, items: [{ serviceId, optionIds: [], quantity: 1 }], addressId: address.id, slotId: await freeSlot(), paymentMethod: 'PAY_AFTER_SERVICE' as const };
    await expectHttpError(admin.admin.bookings.create({ ...base, customerId: 'cus_missing' }), 404, 'NOT_FOUND');
    const e = await expectHttpError(admin.admin.bookings.create({ ...base, addressId: other.address.id }), 422, 'VALIDATION_ERROR');
    expect(e.body?.details).toEqual({ addressId: ['Address not found'] });
    await expectHttpError(admin.admin.bookings.create({ ...base, paymentMethod: undefined as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.bookings.create({ ...base, paymentMethod: 'CASH' as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.bookings.create({ ...base, items: [] }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.bookings.create({ ...base, slotId: 'slot_nope' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.bookings.create({ ...base, couponCode: 'NOSUCHCODE' }), 422, 'COUPON_INVALID');
    expect((await admin.admin.customers.bookings(customer.id)).total).toBe(0);
  });

  it('suggests, assigns, reassigns and unassigns a technician', async () => {
    const b = await newBooking();
    const suggestions = await support.admin.bookings.suggestions(b.id);
    expect(suggestions.length).toBeGreaterThan(1);
    expect(suggestions.length).toBeLessThanOrEqual(8);
    for (const x of suggestions) {
      expect(x).toMatchObject({ technician: { id: expect.any(String), name: expect.any(String), kycStatus: 'APPROVED', active: true }, score: expect.any(Number), distanceKm: expect.any(Number), reasons: expect.any(Array), conflicts: expect.any(Array) });
    }
    expect(suggestions.map((x) => x.score)).toEqual([...suggestions.map((x) => x.score)].sort((a, z) => z - a));

    const [first, second] = await freeTechnicians(b.id);
    const loadBefore = (await admin.admin.technicians.get(first!.id)).currentLoad;
    const assigned = await bookingMgr.admin.bookings.assign(b.id, first!.id, 'Closest to the customer');
    expect(assigned).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', technician: { id: first!.id, name: first!.name } });
    expect(assigned.timeline.at(-1)).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', note: 'Closest to the customer', actor: { type: 'ADMIN' } });
    expect((await admin.admin.technicians.get(first!.id)).currentLoad).toBe(loadBefore + 1);
    // The technician now has an open job request for this booking and a notification about it.
    expect(await openRequests(b.id)).toMatchObject([{ technicianId: first!.id, status: 'OPEN', booking: { id: b.id } }]);
    const notes = await withStore((store) => store.notifications.find({ owner: first!.id }, { limit: 1 }));
    expect(notes[0]).toMatchObject({ title: 'New job request', link: `/jobs/${b.id}` });
    expect(await audited('Booking', 'booking.assign', b.id)).toBe(true);

    await expectHttpError(bookingMgr.admin.bookings.assign(b.id, first!.id), 409, 'ALREADY_ASSIGNED');
    await expectHttpError(bookingMgr.admin.bookings.assign(b.id, 'tech_missing'), 404, 'NOT_FOUND');
    const inactive = (await admin.admin.technicians.list({ kycStatus: 'SUSPENDED' })).items[0]!;
    await expectHttpError(bookingMgr.admin.bookings.assign(b.id, inactive.id), 409, 'TECHNICIAN_UNAVAILABLE');

    const reassigned = await bookingMgr.admin.bookings.assign(b.id, second!.id);
    expect(reassigned).toMatchObject({ status: 'TECHNICIAN_ASSIGNED', technician: { id: second!.id } });
    expect(reassigned.timeline.at(-1)).toMatchObject({ status: 'REASSIGNED' });
    expect(await openRequests(b.id)).toMatchObject([{ technicianId: second!.id }]);
    expect((await admin.admin.technicians.get(first!.id)).currentLoad).toBe(loadBefore);

    const unassigned = await bookingMgr.admin.bookings.unassign(b.id, 'Customer asked for someone else');
    expect(unassigned).toMatchObject({ status: 'CONFIRMED', technician: null });
    expect(unassigned.timeline.at(-1)!.note).toContain('Customer asked for someone else');
    expect(await openRequests(b.id)).toEqual([]);
    expect(await audited('Booking', 'booking.unassign', b.id)).toBe(true);
    await expectHttpError(bookingMgr.admin.bookings.unassign(b.id, 'again'), 409, 'INVALID_TRANSITION');
  });

  it('applies status overrides through the state machine only', async () => {
    const b = await newBooking();
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'COMPLETED'), 409, 'INVALID_TRANSITION');
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'IN_PROGRESS'), 409, 'INVALID_TRANSITION');
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'NOT_A_STATUS' as never), 409, 'INVALID_TRANSITION');
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'TECHNICIAN_ASSIGNED'), 409, 'USE_ASSIGNMENT');
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'REFUNDED'), 409, 'USE_REFUND');
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'REFUND_PENDING'), 409, 'USE_REFUND');
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, undefined as never), 422, 'VALIDATION_ERROR');
    expect((await admin.admin.bookings.get(b.id)).status).toBe('CONFIRMED');

    // Forward along the machine, then back to CONFIRMED, which frees the technician.
    const [tech] = await freeTechnicians(b.id);
    await admin.admin.bookings.assign(b.id, tech!.id);
    const accepted = await admin.admin.bookings.updateStatus(b.id, 'TECHNICIAN_ACCEPTED', 'Confirmed by phone');
    expect(accepted.status).toBe('TECHNICIAN_ACCEPTED');
    expect(accepted.timeline.at(-1)).toMatchObject({ status: 'TECHNICIAN_ACCEPTED', note: 'Confirmed by phone' });
    expect(await audited('Booking', 'booking.status', b.id)).toBe(true);
    const load = (await admin.admin.technicians.get(tech!.id)).currentLoad;
    const back = await admin.admin.bookings.updateStatus(b.id, 'CONFIRMED');
    expect(back).toMatchObject({ status: 'CONFIRMED', technician: null });
    expect((await admin.admin.technicians.get(tech!.id)).currentLoad).toBe(load - 1);
    expect(await openRequests(b.id)).toEqual([]);

    const cancelled = await admin.admin.bookings.updateStatus(b.id, 'CANCELLED');
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Cancelled by admin' });
    await expectHttpError(admin.admin.bookings.updateStatus(b.id, 'CONFIRMED'), 409, 'INVALID_TRANSITION');
  });

  it('completes a job through the status endpoint and settles it', async () => {
    const b = await newBooking();
    const [tech] = await freeTechnicians(b.id);
    await admin.admin.bookings.assign(b.id, tech!.id);
    for (const next of ['TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'] as const) await admin.admin.bookings.updateStatus(b.id, next);
    const before = await admin.admin.technicians.get(tech!.id);
    const done = await admin.admin.bookings.updateStatus(b.id, 'COMPLETED');
    expect(done).toMatchObject({ status: 'COMPLETED', paymentStatus: 'PAY_AFTER_SERVICE' });
    expect((await admin.admin.technicians.get(tech!.id)).jobsCompleted).toBe(before.jobsCompleted + 1);
    const { ledger } = await admin.admin.technicians.earnings(tech!.id);
    expect(ledger.filter((e) => e.bookingId === b.id).map((e) => e.type).sort()).toEqual(['COMMISSION', 'CREDIT']);
  });

  it('cancels with a reason, with and without a refund', async () => {
    const plain = await newBooking();
    const e = await expectHttpError(bookingMgr.admin.bookings.cancel(plain.id, '  ', false), 422, 'VALIDATION_ERROR');
    expect(e.body?.details).toEqual({ reason: ['Required'] });
    const [tech] = await freeTechnicians(plain.id);
    await admin.admin.bookings.assign(plain.id, tech!.id);
    const cancelled = await bookingMgr.admin.bookings.cancel(plain.id, 'Customer moved out', false);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Customer moved out', paymentStatus: 'PAY_AFTER_SERVICE' });
    expect(await openRequests(plain.id)).toEqual([]);
    expect((await admin.admin.customers.transactions(plain.customer.id)).total).toBe(0);
    expect(await audited('Booking', 'booking.cancel', plain.id)).toBe(true);
    await expectHttpError(bookingMgr.admin.bookings.cancel(plain.id, 'Twice', false), 409, 'INVALID_TRANSITION');

    // A paid booking cancelled without a refund keeps its money state.
    const kept = await paidBooking();
    expect(kept.paymentStatus).toBe('PAID');
    expect(await bookingMgr.admin.bookings.cancel(kept.id, 'No refund due', false)).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAID' });

    // With a refund: a PENDING refund for the full amount, left for the settlement job (no gateway call here).
    const paid = await paidBooking();
    let gatewayRefunds = 0;
    const realRefund = s.gateway.refund.bind(s.gateway);
    s.gateway.refund = async (input) => { gatewayRefunds++; return realRefund(input); };
    const refunded = await bookingMgr.admin.bookings.cancel(paid.id, 'Technician unavailable', true);
    expect(refunded).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'REFUND_PENDING', cancellationReason: 'Technician unavailable' });
    const txns = (await admin.admin.customers.transactions(paid.customer.id)).items;
    expect(txns.filter((t) => t.type === 'REFUND')).toMatchObject([{ bookingId: paid.id, status: 'PENDING', amount: paid.breakdown.total }]);
    expect(gatewayRefunds).toBe(0);
    s.gateway.refund = realRefund;
  });

  it('validates refunds and creates a pending refund', async () => {
    const paid = await paidBooking();
    await admin.admin.bookings.cancel(paid.id, 'Cancelled first', false);
    const total = paid.breakdown.total;

    await expectHttpError(bookingMgr.admin.bookings.refund(paid.id, 100, 'Not allowed', 'GATEWAY'), 403); // needs payments:edit
    await expectHttpError(finance.admin.bookings.refund(paid.id, 100, ' ', 'GATEWAY'), 422, 'VALIDATION_ERROR');
    for (const bad of [0, -500, total + 1, 100.5, Number.NaN]) {
      const e = await expectHttpError(finance.admin.bookings.refund(paid.id, bad, 'Goodwill', 'GATEWAY'), 422, 'VALIDATION_ERROR');
      expect(e.body?.details?.amount, String(bad)).toBeDefined();
    }
    await expectHttpError(finance.admin.bookings.refund(paid.id, undefined as never, 'Goodwill', 'GATEWAY'), 422, 'VALIDATION_ERROR');
    expect((await admin.admin.bookings.get(paid.id)).status).toBe('CANCELLED');

    const amount = Math.floor(total / 2);
    const txn = await finance.admin.bookings.refund(paid.id, amount, 'Partial goodwill refund', 'MANUAL', 'UTR123456');
    expect(txn).toMatchObject({ bookingId: paid.id, type: 'REFUND', status: 'PENDING', amount, reference: 'UTR123456', gatewayRef: null, customer: { id: paid.customer.id } });
    const after = await admin.admin.bookings.get(paid.id);
    expect(after).toMatchObject({ status: 'REFUND_PENDING', paymentStatus: 'REFUND_PENDING' });
    expect(after.timeline.at(-1)!.note).toContain('Partial goodwill refund');
    expect(await audited('Booking', 'booking.refund', paid.id)).toBe(true);
    await expectHttpError(finance.admin.bookings.refund(paid.id, 100, 'Second refund', 'GATEWAY'), 409, 'INVALID_TRANSITION');

    // Nothing to refund on an unpaid booking, and not before it is completed or cancelled.
    const unpaid = await newBooking();
    await expectHttpError(finance.admin.bookings.refund(unpaid.id, 100, 'Too early', 'GATEWAY'), 409, 'INVALID_TRANSITION');
    await admin.admin.bookings.cancel(unpaid.id, 'Cancelled', false);
    await expectHttpError(finance.admin.bookings.refund(unpaid.id, 100, 'Nothing paid', 'GATEWAY'), 409, 'NOT_REFUNDABLE');
    await expectHttpError(finance.admin.bookings.refund('bk_missing', 100, 'Unknown', 'GATEWAY'), 404);
  });

  it('reschedules to another slot', async () => {
    const b = await newBooking();
    const slotId = await freeSlot();
    const moved = await bookingMgr.admin.bookings.reschedule(b.id, slotId, 'Customer travelling');
    expect(moved.scheduledStart).not.toBe(b.scheduledStart);
    expect(dateKey(moved.scheduledStart)).toBe(/^slot_(\d{4}-\d{2}-\d{2})_/.exec(slotId)![1]);
    expect(new Date(moved.scheduledEnd).getTime() - new Date(moved.scheduledStart).getTime()).toBe(new Date(b.scheduledEnd).getTime() - new Date(b.scheduledStart).getTime());
    expect(moved.timeline.at(-1)).toMatchObject({ status: 'NOTE', title: 'Rescheduled', actor: { type: 'ADMIN' } });
    expect(moved.timeline.at(-1)!.note).toContain('Customer travelling');
    expect(moved.status).toBe('CONFIRMED');
    expect(await audited('Booking', 'booking.reschedule', b.id)).toBe(true);

    await expectHttpError(bookingMgr.admin.bookings.reschedule(b.id, 'slot_bad'), 422, 'VALIDATION_ERROR');
    await expectHttpError(bookingMgr.admin.bookings.reschedule(b.id, `slot_${dateKey(addDays(new Date(), -1))}_1000`), 422, 'VALIDATION_ERROR');
    await admin.admin.bookings.cancel(b.id, 'Done with it', false);
    await expectHttpError(bookingMgr.admin.bookings.reschedule(b.id, await freeSlot()), 409, 'INVALID_TRANSITION');
  });

  it('adds internal notes', async () => {
    const b = await newBooking();
    const noted = await bookingMgr.admin.bookings.addNote(b.id, '  Customer prefers mornings  ');
    expect(noted.timeline.at(-1)).toMatchObject({ status: 'NOTE', title: 'Note added', note: 'Customer prefers mornings', actor: { type: 'ADMIN' } });
    expect(noted.status).toBe(b.status);
    await expectHttpError(bookingMgr.admin.bookings.addNote(b.id, '   '), 422, 'VALIDATION_ERROR');
  });
});

/* ------------------------------------------------------------------ customers */
describe('admin customers', () => {
  it('lists, filters, searches and paginates', async () => {
    const all = await withStore((store) => store.customers.all());
    const p1 = await support.admin.customers.list({ pageSize: 5 });
    expect(p1).toMatchObject({ page: 1, pageSize: 5, total: all.length });
    expect(p1.items).toHaveLength(5);
    expect(p1.items[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), phone: expect.any(String), status: expect.any(String), bookingsCount: expect.any(Number) });
    const p2 = await support.admin.customers.list({ pageSize: 5, page: 2 });
    expect(p2.items.some((c) => ids(p1.items).includes(c.id))).toBe(false);

    for (const status of ['ACTIVE', 'INACTIVE'] as const) {
      const page = await support.admin.customers.list({ status, pageSize: 200 });
      expect(page.total).toBe(all.filter((c) => c.status === status).length);
      expect(page.items.every((c) => c.status === status)).toBe(true);
    }
    const target = all[all.length - 1]!;
    expect(ids((await support.admin.customers.list({ q: target.phone })).items)).toEqual([target.id]);
    expect(ids((await support.admin.customers.list({ q: target.name.toUpperCase(), pageSize: 200 })).items)).toContain(target.id);
    expect((await support.admin.customers.list({ q: 'zzz-no-such-customer' })).total).toBe(0);
  });

  it('returns a customer with addresses, bookings, orders, transactions and tickets', async () => {
    const { id } = await s.customer();
    const d = await withStore(async (store) => ({
      addresses: await store.addresses.find({ owner: id }), bookings: await store.bookings.count({ customerId: id }), orders: await store.orders.count({ customerId: id }),
      transactions: await store.transactions.count({ customerId: id }), tickets: await store.tickets.find({ customerId: id }),
    }));
    const c = await support.admin.customers.get(id);
    expect(c).toMatchObject({ id, status: 'ACTIVE' });
    expect(sorted(ids(c.addresses))).toEqual(sorted(ids(d.addresses)));
    expect(c.addresses.length).toBeGreaterThan(0);

    const bookings = await support.admin.customers.bookings(id, { pageSize: 3 });
    expect(bookings.total).toBe(d.bookings);
    expect(bookings.total).toBeGreaterThan(0);
    expect(bookings.items.length).toBeLessThanOrEqual(3);
    expect(bookings.items.every((b) => b.customer.id === id)).toBe(true);
    const orders = await support.admin.customers.orders(id);
    expect(orders.total).toBe(d.orders);
    expect(orders.items.every((o) => o.customer.id === id)).toBe(true);
    const txns = await support.admin.customers.transactions(id);
    expect(txns.total).toBe(d.transactions);
    expect(txns.items.every((t) => t.customer.id === id)).toBe(true);
    expect(sorted(ids(await support.admin.customers.tickets(id)))).toEqual(sorted(ids(d.tickets)));

    for (const call of started<Promise<unknown>>([support.admin.customers.get('cus_missing'), support.admin.customers.bookings('cus_missing'), support.admin.customers.orders('cus_missing'), support.admin.customers.transactions('cus_missing'), support.admin.customers.tickets('cus_missing')])) {
      await expectHttpError(call, 404, 'NOT_FOUND');
    }
  });

  it('deactivates a customer, ending their sessions, and reactivates them', async () => {
    const phone = '9001200001';
    const c = await s.customer(phone);
    expect((await c.api.customer.profile()).status).toBe('ACTIVE');

    await expectHttpError(admin.admin.customers.setStatus(c.id, 'BLOCKED' as never, 'x'), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.customers.setStatus(c.id, 'INACTIVE', '  '), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.customers.setStatus('cus_missing', 'INACTIVE', 'x'), 404);
    expect((await c.api.customer.profile()).status).toBe('ACTIVE');

    const off = await admin.admin.customers.setStatus(c.id, 'INACTIVE', 'Repeated no-shows');
    expect(off).toMatchObject({ id: c.id, status: 'INACTIVE' });
    // The token issued before the deactivation no longer works anywhere.
    await expectHttpError(c.api.customer.profile(), 401);
    await expectHttpError(c.api.auth.me(), 401);
    const sessions = await withStore((store) => store.sessions.find({ principalId: c.id }));
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((x) => !!x.revokedAt)).toBe(true);
    expect(await audited('Customer', 'customer.deactivate', c.id)).toBe(true);
    expect(ids((await admin.admin.customers.list({ status: 'INACTIVE', pageSize: 200 })).items)).toContain(c.id);

    const on = await admin.admin.customers.setStatus(c.id, 'ACTIVE', 'Appeal accepted');
    expect(on.status).toBe('ACTIVE');
    expect(await audited('Customer', 'customer.activate', c.id)).toBe(true);
    await expectHttpError(c.api.customer.profile(), 401); // the old session stays revoked
    const again = await s.customer(phone);
    expect(again.id).toBe(c.id);
    expect((await again.api.customer.profile()).status).toBe('ACTIVE');
  });
});

/* ------------------------------------------------------------------ technicians */
describe('admin technicians', () => {
  let all: Technician[];
  beforeAll(async () => { all = await withStore((store) => store.technicians.all()); });

  it('lists with filters and pagination', async () => {
    const p1 = await support.admin.technicians.list({ pageSize: 6 });
    expect(p1).toMatchObject({ page: 1, pageSize: 6, total: all.length });
    expect(p1.items).toHaveLength(6);
    const p2 = await support.admin.technicians.list({ pageSize: 6, page: 2 });
    expect(p2.items.some((t) => ids(p1.items).includes(t.id))).toBe(false);

    for (const kycStatus of ['APPROVED', 'SUBMITTED', 'UNDER_REVIEW', 'SUSPENDED', 'REJECTED'] as const) {
      const page = await support.admin.technicians.list({ kycStatus, pageSize: 200 });
      expect(page.total, kycStatus).toBe(all.filter((t) => t.kycStatus === kycStatus).length);
      expect(page.total, kycStatus).toBeGreaterThan(0);
      expect(page.items.every((t) => t.kycStatus === kycStatus)).toBe(true);
    }
    for (const online of [true, false]) {
      const page = await support.admin.technicians.list({ online, pageSize: 200 });
      expect(sorted(ids(page.items))).toEqual(sorted(ids(all.filter((t) => t.online === online))));
    }
    const categoryId = all[0]!.categoryIds[0]!;
    const byCategory = await support.admin.technicians.list({ categoryId, pageSize: 200 });
    expect(sorted(ids(byCategory.items))).toEqual(sorted(ids(all.filter((t) => t.categoryIds.includes(categoryId)))));
    expect(byCategory.total).toBeLessThan(all.length);
    const areaId = all[0]!.serviceAreaIds[0]!;
    const byArea = await support.admin.technicians.list({ areaId, pageSize: 200 });
    expect(sorted(ids(byArea.items))).toEqual(sorted(ids(all.filter((t) => t.serviceAreaIds.includes(areaId)))));
    const combo = await support.admin.technicians.list({ areaId, categoryId, online: true, kycStatus: 'APPROVED', pageSize: 200 });
    expect(combo.total).toBe(all.filter((t) => t.serviceAreaIds.includes(areaId) && t.categoryIds.includes(categoryId) && t.online && t.kycStatus === 'APPROVED').length);
    expect(ids((await support.admin.technicians.list({ q: all[2]!.phone })).items)).toEqual([all[2]!.id]);
    expect((await support.admin.technicians.get(all[2]!.id)).name).toBe(all[2]!.name);
    await expectHttpError(support.admin.technicians.get('tech_missing'), 404, 'NOT_FOUND');
  });

  it('onboards and updates a technician', async () => {
    const input = { name: '  Ravi Kumar ', phone: '+91 90123 45678', email: 'ravi@example.com', categoryIds: [all[0]!.categoryIds[0]!], serviceAreaIds: [all[0]!.serviceAreaIds[0]!], skills: ['AC repair'], experienceYears: 4 };
    const bad = await expectHttpError(techMgr.admin.technicians.create({ ...input, name: ' ', phone: '12345', categoryIds: [], serviceAreaIds: [] }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(bad.body?.details ?? {}).sort()).toEqual(['categoryIds', 'name', 'phone', 'serviceAreaIds']);

    const t = await techMgr.admin.technicians.create(input);
    expect(t).toMatchObject({ name: 'Ravi Kumar', phone: '9012345678', email: 'ravi@example.com', kycStatus: 'SUBMITTED', active: false, online: false, skills: ['AC repair'], experienceYears: 4, rating: 0, jobsCompleted: 0, currentLoad: 0, kycDocuments: [], bank: null });
    expect((await admin.admin.technicians.get(t.id)).phone).toBe('9012345678');
    expect(await audited('Technician', 'technician.create', t.id)).toBe(true);
    await expectHttpError(techMgr.admin.technicians.create(input), 409, 'DUPLICATE_PHONE');
    await expectHttpError(techMgr.admin.technicians.create({ ...input, phone: all[0]!.phone }), 409, 'DUPLICATE_PHONE');

    // Only profile fields can be edited; anything else in the body is ignored.
    const patched = await techMgr.admin.technicians.update(t.id, { name: 'Ravi K', skills: ['AC repair', 'Fridge'], experienceYears: 5, rating: 5, kycStatus: 'APPROVED', active: true, phone: '9999999999' } as never);
    expect(patched).toMatchObject({ name: 'Ravi K', skills: ['AC repair', 'Fridge'], experienceYears: 5, rating: 0, kycStatus: 'SUBMITTED', active: false, phone: '9012345678', email: 'ravi@example.com' });
    expect(await audited('Technician', 'technician.update', t.id)).toBe(true);
    await expectHttpError(techMgr.admin.technicians.update(t.id, { name: '' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(techMgr.admin.technicians.update(t.id, { categoryIds: [] }), 422, 'VALIDATION_ERROR');
    await expectHttpError(techMgr.admin.technicians.update(t.id, { experienceYears: -1 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(techMgr.admin.technicians.update('tech_missing', { name: 'X' }), 404);
    expect((await admin.admin.technicians.get(t.id)).name).toBe('Ravi K');
  });

  it('approves KYC, with per-document decisions', async () => {
    const t = all.find((x) => x.kycStatus === 'SUBMITTED' && x.kycDocuments.length >= 2)!;
    await expectHttpError(techMgr.admin.technicians.reviewKyc(t.id, 'MAYBE' as never), 422, 'VALIDATION_ERROR');
    await expectHttpError(techMgr.admin.technicians.reviewKyc(t.id, 'APPROVED', undefined, [{ id: t.kycDocuments[0]!.id, status: 'PENDING' as never }]), 422, 'VALIDATION_ERROR');

    const approved = await techMgr.admin.technicians.reviewKyc(t.id, 'APPROVED', undefined, [{ id: t.kycDocuments[0]!.id, status: 'REJECTED', note: 'Blurry, but identity confirmed otherwise' }]);
    expect(approved).toMatchObject({ id: t.id, kycStatus: 'APPROVED', active: true, rejectionReason: null });
    expect(approved.kycDocuments[0]).toMatchObject({ status: 'REJECTED', note: 'Blurry, but identity confirmed otherwise' });
    expect(approved.kycDocuments.slice(1).every((d) => d.status === 'VERIFIED')).toBe(true);
    expect(await withStore((store) => store.notifications.find({ owner: t.id }, { limit: 1 }))).toMatchObject([{ title: 'KYC approved' }]);
    expect(await audited('Technician', 'technician.kyc.approve', t.id)).toBe(true);
    await expectHttpError(techMgr.admin.technicians.reviewKyc(t.id, 'REJECTED', 'Changed my mind'), 409, 'INVALID_TRANSITION');
    expect(ids((await admin.admin.dashboard.pendingApprovals())).includes(t.id)).toBe(false);
  });

  it('rejects KYC only with a reason', async () => {
    const t = all.find((x) => x.kycStatus === 'UNDER_REVIEW')!;
    const e = await expectHttpError(techMgr.admin.technicians.reviewKyc(t.id, 'REJECTED', '  '), 422, 'VALIDATION_ERROR');
    expect(e.body?.details).toEqual({ reason: ['Required'] });
    expect((await admin.admin.technicians.get(t.id)).kycStatus).toBe('UNDER_REVIEW');

    const rejected = await techMgr.admin.technicians.reviewKyc(t.id, 'REJECTED', 'Address proof is expired');
    expect(rejected).toMatchObject({ kycStatus: 'REJECTED', active: false, online: false, rejectionReason: 'Address proof is expired' });
    expect(await withStore((store) => store.notifications.find({ owner: t.id }, { limit: 1 }))).toMatchObject([{ title: 'KYC rejected', body: 'Address proof is expired' }]);
    expect(await audited('Technician', 'technician.kyc.reject', t.id)).toBe(true);
    await expectHttpError(techMgr.admin.technicians.reviewKyc('tech_missing', 'APPROVED'), 404);
  });

  it('suspends a technician, ending their sessions, and reactivates them', async () => {
    const tech = await s.technician();
    expect(await tech.api.auth.me()).toMatchObject({ id: tech.id, kycStatus: 'APPROVED' });

    await expectHttpError(techMgr.admin.technicians.setStatus(tech.id, 'SUSPEND', ' '), 422, 'VALIDATION_ERROR');
    await expectHttpError(techMgr.admin.technicians.setStatus(tech.id, 'DELETE' as never, 'x'), 422, 'VALIDATION_ERROR');
    await expectHttpError(techMgr.admin.technicians.setStatus(tech.id, 'REACTIVATE', 'Not suspended'), 409, 'INVALID_TRANSITION');
    expect((await tech.api.auth.me()).id).toBe(tech.id);

    const suspended = await techMgr.admin.technicians.setStatus(tech.id, 'SUSPEND', 'Customer complaints');
    expect(suspended).toMatchObject({ kycStatus: 'SUSPENDED', active: false, online: false });
    await expectHttpError(tech.api.auth.me(), 401);
    const sessions = await withStore((store) => store.sessions.find({ principalId: tech.id }));
    expect(sessions.every((x) => !!x.revokedAt)).toBe(true);
    expect(await audited('Technician', 'technician.suspend', tech.id)).toBe(true);
    await expectHttpError(techMgr.admin.technicians.setStatus(tech.id, 'SUSPEND', 'Again'), 409, 'INVALID_TRANSITION');
    // A suspended technician cannot be given work.
    const b = await newBooking();
    await expectHttpError(admin.admin.bookings.assign(b.id, tech.id), 409, 'TECHNICIAN_UNAVAILABLE');

    const back = await techMgr.admin.technicians.setStatus(tech.id, 'REACTIVATE', 'Issue resolved');
    expect(back).toMatchObject({ kycStatus: 'APPROVED', active: true, online: false });
    expect(await audited('Technician', 'technician.reactivate', tech.id)).toBe(true);
    await expectHttpError(tech.api.auth.me(), 401);
    expect((await (await s.technician()).api.auth.me()).id).toBe(tech.id);
  });

  it('signs a short-lived link to a KYC document and audits the view', async () => {
    const t = all.find((x) => x.kycDocuments.length > 0 && x.kycStatus === 'APPROVED')!;
    const [docA, docB] = t.kycDocuments;
    // No file has been uploaded for the seeded documents.
    await expectHttpError(support.admin.technicians.kycDocumentUrl(t.id, docA!.id), 404, 'NOT_FOUND');
    await expectHttpError(support.admin.technicians.kycDocumentUrl(t.id, 'doc_missing'), 404, 'NOT_FOUND');

    const key = `kyc/${t.id}/${uid('f')}.pdf`;
    await s.built.services.storage.put(key, Buffer.from('%PDF-1.4 test'), 'application/pdf');
    await withStore(async (store) => { store.files.add({ id: uid('file'), key, fileName: docA!.fileName, contentType: 'application/pdf', size: 13, purpose: 'kyc', ownerId: t.id, createdAt: new Date().toISOString() }); });
    // A file of the same name that belongs to someone else must never be served for this technician.
    const foreign = `kyc/${all.find((x) => x.id !== t.id)!.id}/${uid('f')}.pdf`;
    await withStore(async (store) => { store.files.add({ id: docB!.id, key: foreign, fileName: docB!.fileName, contentType: 'application/pdf', size: 1, purpose: 'kyc', ownerId: null, createdAt: new Date().toISOString() }); });
    if (docB!.fileName !== docA!.fileName) await expectHttpError(support.admin.technicians.kycDocumentUrl(t.id, docB!.id), 404, 'NOT_FOUND');

    const before = Date.now();
    const { url, expiresAt } = await support.admin.technicians.kycDocumentUrl(t.id, docA!.id);
    const link = new URL(url);
    expect(link.pathname).toBe(`/api/v1/files/${key}`);
    const ttl = new Date(expiresAt).getTime() - before;
    expect(ttl).toBeGreaterThan(9 * 60_000);
    expect(ttl).toBeLessThanOrEqual(10 * 60_000 + 5000);
    expect(Number(link.searchParams.get('expires')) * 1000 - before).toBeLessThanOrEqual(10 * 60_000 + 5000);
    const res = await fetch(`${new URL(s.baseUrl).origin}${link.pathname}${link.search}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('%PDF-1.4 test');
    expect(await audited('Technician', 'technician.kyc.view', t.id)).toBe(true);
    // The technician document itself never carries a link.
    expect(JSON.stringify(await support.admin.technicians.get(t.id))).not.toContain('/files/');
  });

  it('returns jobs, reviews, earnings, payouts and the day schedule', async () => {
    const d = await withStore(async (store) => {
      const bookings = await store.bookings.all();
      const techId = bookings.find((b) => b.technician && b.review)!.technician!.id;
      return { techId, bookings: bookings.filter((b) => b.technician?.id === techId), payouts: await store.payouts.find({ technicianId: techId }), ledger: await store.ledger.find({ owner: techId }) };
    });
    const jobs = await support.admin.technicians.jobs(d.techId, { pageSize: 200 });
    expect(sorted(ids(jobs.items))).toEqual(sorted(ids(d.bookings)));
    expect((await support.admin.technicians.jobs(d.techId, { pageSize: 2 })).items).toHaveLength(2);

    const reviews = await support.admin.technicians.reviews(d.techId, { pageSize: 200 });
    expect(sorted(reviews.items.map((r) => r.bookingId))).toEqual(sorted(d.bookings.filter((b) => b.review).map((b) => b.id)));
    expect(reviews.items[0]).toMatchObject({ id: expect.any(String), rating: expect.any(Number), customerName: expect.any(String) });

    const earnings = await support.admin.technicians.earnings(d.techId);
    for (const k of ['today', 'week', 'month', 'pending', 'available', 'commissionDeducted', 'incentives', 'jobsCompleted'] as const) expect(typeof earnings.summary[k], k).toBe('number');
    expect(sorted(ids(earnings.ledger))).toEqual(sorted(ids(d.ledger)));
    expect(earnings.ledger.length).toBeGreaterThan(0);
    expect(earnings.ledger.map((e) => e.at)).toEqual([...earnings.ledger.map((e) => e.at)].sort((a, z) => new Date(z).getTime() - new Date(a).getTime()));

    expect(sorted(ids(await support.admin.technicians.payouts(d.techId)))).toEqual(sorted(ids(d.payouts)));

    const day = dateKey(d.bookings.find((b) => b.status !== 'CANCELLED')!.scheduledStart);
    const schedule = await support.admin.technicians.schedule(d.techId, day);
    const expected = d.bookings.filter((b) => dateKey(b.scheduledStart) === day && b.status !== 'CANCELLED').sort((a, z) => a.scheduledStart.localeCompare(z.scheduledStart));
    expect(ids(schedule)).toEqual(ids(expected));
    expect(schedule.length).toBeGreaterThan(0);
    expect(await support.admin.technicians.schedule(d.techId, 'not-a-date')).toEqual([]);

    for (const call of started<Promise<unknown>>([support.admin.technicians.jobs('tech_missing'), support.admin.technicians.reviews('tech_missing'), support.admin.technicians.earnings('tech_missing'), support.admin.technicians.payouts('tech_missing'), support.admin.technicians.schedule('tech_missing', day)])) {
      await expectHttpError(call, 404, 'NOT_FOUND');
    }
  });
});

/* ------------------------------------------------------------------ scheduling */
describe('admin scheduling board', () => {
  it('returns the technicians with their jobs and the unassigned bookings of a day', async () => {
    // Make sure the chosen day has both an assigned and an unassigned booking.
    const waiting = await newBooking();
    const day = dateKey(waiting.scheduledStart);
    const busy = await newBooking();
    const [tech] = await freeTechnicians(busy.id);
    await admin.admin.bookings.assign(busy.id, tech!.id);
    const busyDay = dateKey(busy.scheduledStart);

    const d = await withStore(async (store) => ({ bookings: await store.bookings.all(), technicians: await store.technicians.all(), services: await store.services.all(), areas: await store.areas.all() }));
    const expectedBoard = (date: string, categoryId?: string, areaId?: string) => {
      const techs = d.technicians.filter((t) => t.kycStatus === 'APPROVED' && t.active && (!categoryId || t.categoryIds.includes(categoryId)) && (!areaId || t.serviceAreaIds.includes(areaId)));
      const dayBookings = d.bookings.filter((b) => dateKey(b.scheduledStart) === date);
      return {
        technicians: Object.fromEntries(techs.map((t) => [t.id, dayBookings.filter((b) => b.technician?.id === t.id && ([...ASSIGNED_STATUSES, 'COMPLETED'] as string[]).includes(b.status)).sort((a, z) => a.scheduledStart.localeCompare(z.scheduledStart)).map((b) => b.id)])),
        unassigned: dayBookings.filter((b) => !b.technician && ['PENDING', 'CONFIRMED'].includes(b.status)
          && (!categoryId || b.items.some((i) => d.services.find((x) => x.id === i.serviceId)?.categoryId === categoryId))
          && (!areaId || d.areas.find((a) => a.id === areaId)?.name === b.address.area)).map((b) => b.id),
      };
    };
    const shape = (board: Awaited<ReturnType<Api['admin']['scheduling']['board']>>) => ({ technicians: Object.fromEntries(board.technicians.map((t) => [t.id, ids(t.jobs)])), unassigned: ids(board.unassigned) });

    for (const date of [...new Set([day, busyDay])]) {
      const board = await support.admin.scheduling.board(date);
      expect(Object.keys(board).sort()).toEqual(['technicians', 'unassigned']);
      expect(Object.keys(board.technicians[0]!).sort()).toEqual(['avatarUrl', 'id', 'jobs', 'name', 'online']);
      const got = shape(board);
      const want = expectedBoard(date);
      expect(got.technicians).toEqual(want.technicians);
      expect(sorted(got.unassigned)).toEqual(sorted(want.unassigned));
      expect(board.unassigned.map((b) => b.scheduledStart)).toEqual([...board.unassigned.map((b) => b.scheduledStart)].sort());
    }
    const board = await support.admin.scheduling.board(busyDay);
    expect(board.technicians.find((t) => t.id === tech!.id)!.jobs.map((b) => b.id)).toContain(busy.id);
    expect(ids((await support.admin.scheduling.board(day)).unassigned)).toContain(waiting.id);

    // Filters narrow both the technician rows and the unassigned column.
    const categoryId = d.services.find((x) => x.id === serviceId)!.categoryId;
    const otherCategory = d.services.find((x) => x.categoryId !== categoryId)!.categoryId;
    const areaId = d.areas.find((a) => a.name === waiting.address.area)!.id;
    for (const [c, a] of [[categoryId, undefined], [otherCategory, undefined], [undefined, areaId], [categoryId, areaId], [undefined, 'area_missing']] as const) {
      const got = shape(await support.admin.scheduling.board(day, { categoryId: c, areaId: a }));
      const want = expectedBoard(day, c, a);
      expect(got.technicians, `${c} ${a}`).toEqual(want.technicians);
      expect(sorted(got.unassigned), `${c} ${a}`).toEqual(sorted(want.unassigned));
    }
    expect(ids((await support.admin.scheduling.board(day, { categoryId })).unassigned)).toContain(waiting.id);
    expect(ids((await support.admin.scheduling.board(day, { categoryId: otherCategory })).unassigned)).not.toContain(waiting.id);

    const empty = await support.admin.scheduling.board('2001-01-01');
    expect(empty.unassigned).toEqual([]);
    expect(empty.technicians.length).toBeGreaterThan(0);
    expect(empty.technicians.every((t) => t.jobs.length === 0)).toBe(true);
    expect((await support.admin.scheduling.board('garbage')).unassigned).toEqual([]);
  });
});

/* ------------------------------------------------------------------ access control */
describe('admin ops access control', () => {
  it('rejects callers without an admin session', async () => {
    const a = s.anon.admin;
    const calls = started<Promise<unknown>>([
      a.dashboard.metrics(), a.dashboard.bookingsSeries('daily'), a.dashboard.recentBookings(), a.bookings.list(), a.bookings.get('x'), a.bookings.cancel('x', 'r', false), a.bookings.refund('x', 1, 'r', 'GATEWAY'),
      a.customers.list(), a.customers.get('x'), a.customers.setStatus('x', 'INACTIVE', 'r'), a.technicians.list(), a.technicians.get('x'), a.technicians.reviewKyc('x', 'APPROVED'), a.technicians.kycDocumentUrl('x', 'y'),
      a.scheduling.board(dateKey(new Date())),
    ]);
    for (const call of calls) await expectHttpError(call, 401, 'UNAUTHORIZED');
    // Customer and technician sessions are not admin sessions.
    const customer = await s.customer('9001200002');
    await expectHttpError(customer.api.admin.bookings.list(), 401);
    await expectHttpError(customer.api.admin.dashboard.metrics(), 401);
    const technician = await s.technician();
    await expectHttpError(technician.api.admin.technicians.list(), 401);
    await expectHttpError(technician.api.admin.customers.list(), 401);
  });

  it('enforces the permission of each endpoint', async () => {
    const b = await newBooking();
    const tech = (await freeTechnicians(b.id))[0]!;
    const customerId = b.customer.id;
    const pendingTech = (await admin.admin.technicians.list({ kycStatus: 'SUBMITTED' })).items[0]!;
    const slotId = await freeSlot();
    const denied: [string, Promise<unknown>][] = [
      // bookings:create
      ['create (support)', support.admin.bookings.create({ customerId, items: [{ serviceId, optionIds: [], quantity: 1 }], addressId: b.address.id, slotId, paymentMethod: 'PAY_AFTER_SERVICE' })],
      ['create (finance)', finance.admin.bookings.create({ customerId, items: [{ serviceId, optionIds: [], quantity: 1 }], addressId: b.address.id, slotId, paymentMethod: 'PAY_AFTER_SERVICE' })],
      // bookings:edit
      ['assign', support.admin.bookings.assign(b.id, tech.id)], ['unassign', techMgr.admin.bookings.unassign(b.id, 'r')], ['reschedule', finance.admin.bookings.reschedule(b.id, slotId)],
      ['status', support.admin.bookings.updateStatus(b.id, 'CANCELLED')], ['cancel', techMgr.admin.bookings.cancel(b.id, 'r', false)], ['note', finance.admin.bookings.addNote(b.id, 'n')],
      // bookings:export, payments:edit
      ['export', techMgr.admin.bookings.export({})], ['refund (booking manager)', bookingMgr.admin.bookings.refund(b.id, 100, 'r', 'GATEWAY')], ['refund (support)', support.admin.bookings.refund(b.id, 100, 'r', 'GATEWAY')],
      // customers:view, customers:edit
      ['customers list', finance.admin.customers.list()], ['customer', techMgr.admin.customers.get(customerId)], ['customer bookings', finance.admin.customers.bookings(customerId)],
      ['customer orders', techMgr.admin.customers.orders(customerId)], ['customer transactions', finance.admin.customers.transactions(customerId)], ['customer tickets', techMgr.admin.customers.tickets(customerId)],
      ['customer status (support)', support.admin.customers.setStatus(customerId, 'INACTIVE', 'r')], ['customer status (booking manager)', bookingMgr.admin.customers.setStatus(customerId, 'INACTIVE', 'r')],
      // technicians:create, technicians:edit, technicians:approve
      ['technician create', bookingMgr.admin.technicians.create({ name: 'N', phone: '9012300000', categoryIds: ['c'], serviceAreaIds: ['a'], skills: [], experienceYears: 1 })],
      ['technician update', finance.admin.technicians.update(tech.id, { name: 'N' })], ['technician status', support.admin.technicians.setStatus(tech.id, 'SUSPEND', 'r')],
      ['kyc review (booking manager)', bookingMgr.admin.technicians.reviewKyc(pendingTech.id, 'APPROVED')], ['kyc review (finance)', finance.admin.technicians.reviewKyc(pendingTech.id, 'REJECTED', 'r')],
    ];
    started(denied.map(([, call]) => call));
    for (const [name, call] of denied) {
      const e = await expectHttpError(call, 403, 'FORBIDDEN').catch((err: Error) => { throw new Error(`${name}: ${err.message}`); });
      expect(e.body?.message, name).toContain('Missing permission');
    }
    // Nothing above went through.
    expect(await admin.admin.bookings.get(b.id)).toMatchObject({ status: 'CONFIRMED', technician: null });
    expect((await admin.admin.customers.get(customerId)).status).toBe('ACTIVE');
    expect((await admin.admin.technicians.get(pendingTech.id)).kycStatus).toBe('SUBMITTED');
    expect((await admin.admin.technicians.get(tech.id)).kycStatus).toBe('APPROVED');

    // The roles that do hold the permission get through.
    expect((await bookingMgr.admin.customers.list({ pageSize: 1 })).items).toHaveLength(1);
    expect((await finance.admin.technicians.list({ pageSize: 1 })).items).toHaveLength(1);
    expect((await techMgr.admin.scheduling.board(dateKey(new Date()))).technicians.length).toBeGreaterThan(0);
  });

  it('denies the view permissions once a role loses them', async () => {
    // Every seeded role can view the dashboard, bookings and technicians, so take them away from one role.
    await superAdmin.admin.roles.update('CUSTOMER_SUPPORT', ['customers:view']);
    const b = (await admin.admin.bookings.list({ pageSize: 1 })).items[0]!;
    const t = (await admin.admin.technicians.list({ pageSize: 1 })).items[0]!;
    const d = support.admin.dashboard;
    const denied: [string, Promise<unknown>][] = [
      ['metrics', d.metrics()], ['bookings series', d.bookingsSeries('daily')], ['revenue series', d.revenueSeries('weekly')], ['categories', d.categoryPerformance()],
      ['recent', d.recentBookings()], ['pending approvals', d.pendingApprovals()], ['payment stats', d.paymentStats()],
      ['bookings', support.admin.bookings.list()], ['booking', support.admin.bookings.get(b.id)], ['suggestions', support.admin.bookings.suggestions(b.id)], ['invoice', support.admin.bookings.invoice(b.id)],
      ['technicians', support.admin.technicians.list()], ['technician', support.admin.technicians.get(t.id)], ['kyc url', support.admin.technicians.kycDocumentUrl(t.id, 'doc')], ['jobs', support.admin.technicians.jobs(t.id)],
      ['reviews', support.admin.technicians.reviews(t.id)], ['earnings', support.admin.technicians.earnings(t.id)], ['payouts', support.admin.technicians.payouts(t.id)], ['schedule', support.admin.technicians.schedule(t.id, dateKey(new Date()))],
      ['board', support.admin.scheduling.board(dateKey(new Date()))],
    ];
    started(denied.map(([, call]) => call));
    for (const [name, call] of denied) await expectHttpError(call, 403, 'FORBIDDEN').catch((err: Error) => { throw new Error(`${name}: ${err.message}`); });
    expect((await support.admin.customers.list({ pageSize: 1 })).items).toHaveLength(1);
  });
});
