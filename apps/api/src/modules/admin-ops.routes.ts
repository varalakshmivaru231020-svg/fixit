/** Admin: dashboard, bookings, customers, technicians, scheduling board. */
import { randomBytes } from 'node:crypto';
import type { Booking, BookingStatus, CategoryPerformance, Customer, DashboardMetrics, PaymentMethod, SeriesPoint, Technician } from '@fixit/api-client';
import { audit, notify, requireAdmin } from '../auth/guards';
import { revokeAllSessions } from '../auth/tokens';
import { ASSIGNED_STATUSES, addTimeline, assignTechnician, cancelBooking, createBooking, findBooking, linesFrom, refundBooking, rescheduleBooking, suggestTechnicians, transition, unassignTechnician, type Actor } from '../domain/bookings';
import { earningsSummary } from '../domain/ledger';
import { conflict, notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef } from '../http/route';
import { addDays, addMinutes, dateKey, endOfDay, iso, monthKey, nowIso, parseDate, rangeBounds, startOfDay, uid, weekKey } from '../http/util';
import type { AppStore, Where } from '../store/store';

const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'PAY_AFTER_SERVICE'];
/** Signed links to KYC documents and exports stay valid this long. */
const PRIVATE_URL_TTL_SECONDS = 600;
const EXPORT_MAX_ROWS = 5000;
/** Newest ledger entries returned with a technician's earnings. */
const LEDGER_LIMIT = 500;
/** Longest span a dashboard series may cover (ten years of days). */
const MAX_SERIES_DAYS = 3660;

const adminActor = (u: { name: string }): Actor => ({ type: 'ADMIN', name: u.name });
const num = (v: unknown) => Number(v ?? 0);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

async function findTechnician(store: AppStore, id: string | undefined): Promise<Technician> {
  const t = await store.technicians.get(id);
  if (!t) notFound('Technician');
  return t;
}
async function findCustomer(store: AppStore, id: string | undefined): Promise<Customer> {
  const c = await store.customers.get(id);
  if (!c) notFound('Customer');
  return c;
}
async function serviceIdsOfCategory(store: AppStore, categoryId: string): Promise<string[]> {
  return (await store.services.find({ categoryId })).map((s) => s.id);
}
/** Bounds of one local day given as YYYY-MM-DD; undefined for anything else (the mock matched nothing then). */
function dayBounds(date: string): { gte: Date; lte: Date } | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const day = parseDate(date, new Date(Number.NaN));
  if (Number.isNaN(day.getTime()) || dateKey(day) !== date) return undefined;
  return { gte: startOfDay(day), lte: endOfDay(day) };
}

/* ---------------- Dashboard ---------------- */
async function metrics(store: AppStore): Promise<DashboardMetrics> {
  const now = new Date();
  const yesterday = startOfDay(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const today = [iso(startOfDay(now)), iso(endOfDay(now))];
  const commission = (side: 'platform' | 'technician') => `COALESCE((doc->'commission'->>'${side}')::numeric, 0)`;
  const doneToday = `status = 'COMPLETED' AND scheduled_end >= $1 AND scheduled_end <= $2`;
  const doneMonth = `status = 'COMPLETED' AND scheduled_end >= $5 AND scheduled_end < $6`;

  const [b] = await store.sql<Record<string, number | string | null>>(
    `SELECT count(*) AS total,
       count(*) FILTER (WHERE scheduled_start >= $1 AND scheduled_start <= $2) AS today,
       count(*) FILTER (WHERE scheduled_start >= $3 AND scheduled_start <= $4) AS yesterday,
       count(*) FILTER (WHERE status IN ('PENDING', 'CONFIRMED') AND technician_id IS NULL) AS unassigned,
       count(*) FILTER (WHERE status = 'PENDING') AS pending,
       count(*) FILTER (WHERE status = 'COMPLETED') AS completed,
       count(*) FILTER (WHERE status IN ('CANCELLED', 'REFUNDED', 'REFUND_PENDING')) AS cancelled,
       COALESCE(sum(total) FILTER (WHERE ${doneToday}), 0) AS revenue_today,
       COALESCE(sum(total) FILTER (WHERE ${doneMonth}), 0) AS revenue_month,
       COALESCE(sum(${commission('platform')}) FILTER (WHERE ${doneToday}), 0) AS commission_today,
       COALESCE(sum(${commission('platform')}) FILTER (WHERE ${doneMonth}), 0) AS commission_month,
       COALESCE(sum(${commission('technician')}) FILTER (WHERE ${doneMonth}), 0) AS technician_month
     FROM bookings`,
    [...today, iso(yesterday), iso(endOfDay(yesterday)), iso(monthStart), iso(nextMonth)],
  );
  const [t] = await store.sql<Record<string, number | string | null>>(
    `SELECT count(*) AS total,
       count(*) FILTER (WHERE kyc_status = 'APPROVED' AND active) AS active,
       count(*) FILTER (WHERE online) AS online,
       count(*) FILTER (WHERE kyc_status IN ('SUBMITTED', 'UNDER_REVIEW')) AS pending
     FROM technicians`,
  );
  const [payouts] = await store.sql<Record<string, number | string | null>>(`SELECT count(*) AS n, COALESCE(sum(amount), 0) AS total FROM payouts WHERE status = 'PENDING'`);
  const [products] = await store.sql<Record<string, number | string | null>>(
    `SELECT count(*) AS total, count(*) FILTER (WHERE active AND stock <= (doc->>'lowStockThreshold')::numeric) AS low FROM products`,
  );
  const [orders] = await store.sql<Record<string, number | string | null>>(
    `SELECT count(*) AS n, COALESCE(sum(total), 0) AS total FROM orders WHERE created_at >= $1 AND created_at <= $2 AND status <> 'CANCELLED'`, today,
  );
  return {
    customers: await store.customers.count(), technicians: num(t?.total), activeTechnicians: num(t?.active), onlineTechnicians: num(t?.online), pendingApprovals: num(t?.pending),
    bookingsTotal: num(b?.total), bookingsToday: num(b?.today), bookingsTodayDelta: num(b?.today) - num(b?.yesterday), unassignedBookings: num(b?.unassigned),
    pendingBookings: num(b?.pending), completedBookings: num(b?.completed), cancelledBookings: num(b?.cancelled),
    revenueToday: num(b?.revenue_today), revenueMonth: num(b?.revenue_month), commissionToday: num(b?.commission_today), commissionMonth: num(b?.commission_month),
    technicianEarningsMonth: num(b?.technician_month), pendingPayouts: num(payouts?.total), pendingPayoutCount: num(payouts?.n),
    products: num(products?.total), lowStockProducts: num(products?.low), productSalesToday: num(orders?.total), ordersToday: num(orders?.n),
  };
}

type SeriesRange = 'daily' | 'weekly' | 'monthly';
const rangeOf = (ctx: Ctx): SeriesRange => { const r = ctx.query('range'); return r === 'weekly' || r === 'monthly' ? r : 'daily'; };
const bucketKey = (range: SeriesRange, at: Date) => (range === 'daily' ? dateKey(at) : range === 'weekly' ? weekKey(at) : `${monthKey(at)}-01`);

/** Local start of every bucket touched by [from, to], oldest first (same walk as the mock: one step per day). */
function bucketStarts(range: SeriesRange, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  const seen = new Set<string>();
  const cur = startOfDay(from);
  const end = startOfDay(to).getTime();
  while (cur.getTime() <= end) {
    const k = bucketKey(range, cur);
    if (!seen.has(k)) { seen.add(k); out.push(parseDate(k, new Date(cur))); }
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}
function nextBucket(range: SeriesRange, start: Date): Date {
  const x = new Date(start);
  if (range === 'monthly') x.setMonth(x.getMonth() + 1); else x.setDate(x.getDate() + (range === 'weekly' ? 7 : 1));
  return x;
}

/**
 * Bookings grouped into day/week/month buckets in SQL. The bucket boundaries are computed here in the business
 * timezone and passed in, so the grouping matches dateKey()/weekKey()/monthKey() exactly.
 */
async function series(store: AppStore, ctx: Ctx, column: 'created_at' | 'scheduled_end', valueSql: string, secondarySql: string, condition = 'TRUE'): Promise<SeriesPoint[]> {
  const range = rangeOf(ctx);
  const end = parseDate(ctx.query('to'), new Date());
  const start = parseDate(ctx.query('from'), addDays(end, range === 'daily' ? -29 : range === 'weekly' ? -12 * 7 : -180));
  if (end.getTime() - start.getTime() > MAX_SERIES_DAYS * 86_400_000) validation('Date range is too large', { from: ['Choose a shorter range'] });
  const starts = bucketStarts(range, start, end);
  const first = starts[0];
  const last = starts[starts.length - 1];
  if (!first || !last) return [];
  const upper = nextBucket(range, last);
  const rows = await store.sql<{ bucket: number | string; value: number | string | null; secondary: number | string | null }>(
    `SELECT width_bucket(${column}, ARRAY(SELECT x::timestamptz FROM jsonb_array_elements_text($1::jsonb) WITH ORDINALITY AS t(x, n) ORDER BY n)) AS bucket,
       ${valueSql} AS value, ${secondarySql} AS secondary
     FROM bookings WHERE ${column} >= $2 AND ${column} < $3 AND ${condition} GROUP BY 1`,
    [JSON.stringify(starts.map(iso)), iso(first), iso(upper)],
  );
  const points: SeriesPoint[] = starts.map((d) => ({ date: iso(d), value: 0, secondary: 0 }));
  for (const r of rows) {
    const pt = points[Number(r.bucket) - 1];
    if (pt) { pt.value = num(r.value); pt.secondary = num(r.secondary); }
  }
  return points;
}

async function categoryPerformance(store: AppStore, from?: string, to?: string): Promise<CategoryPerformance[]> {
  const params: unknown[] = [];
  const conds: string[] = [];
  const { gte, lte } = rangeBounds(from, to);
  if (gte) { params.push(iso(gte)); conds.push(`b.scheduled_start >= $${params.length}`); }
  if (lte) { params.push(iso(lte)); conds.push(`b.scheduled_start <= $${params.length}`); }
  // A booking counts once per category, however many of its services belong to it.
  const rows = await store.sql<{ category_id: string; bookings: number | string; revenue: number | string; done: number | string; cancelled: number | string }>(
    `SELECT x.category_id, count(*) AS bookings,
       COALESCE(sum(x.total) FILTER (WHERE x.status = 'COMPLETED'), 0) AS revenue,
       count(*) FILTER (WHERE x.status = 'COMPLETED') AS done,
       count(*) FILTER (WHERE x.status IN ('CANCELLED', 'REFUNDED', 'REFUND_PENDING')) AS cancelled
     FROM (SELECT DISTINCT s.category_id, b.id, b.status, b.total FROM bookings b JOIN services s ON s.id = ANY(b.service_ids)${conds.length ? ` WHERE ${conds.join(' AND ')}` : ''}) x
     GROUP BY x.category_id`,
    params,
  );
  const byCategory = new Map(rows.map((r) => [r.category_id, r]));
  return (await store.categories.all({ sort: 'seq:asc' })).map((c) => {
    const r = byCategory.get(c.id);
    const done = num(r?.done);
    const closed = done + num(r?.cancelled);
    return { categoryId: c.id, name: c.name, bookings: num(r?.bookings), revenue: num(r?.revenue), completionRate: closed ? Math.round((done / closed) * 1000) / 10 : 0 };
  }).sort((a, z) => z.revenue - a.revenue);
}

/* ---------------- Bookings ---------------- */
/** The list filters of GET /admin/bookings as conditions on projected columns. */
async function bookingFilters(ctx: Ctx): Promise<Where> {
  const where: Where = { paymentStatus: ctx.query('paymentStatus'), customerId: ctx.query('customerId') };
  const status = ctx.query('status');
  const technicianId = ctx.query('technicianId');
  if (status === 'unassigned') {
    where.status = ['PENDING', 'CONFIRMED'];
    where.technicianId = null;
    if (technicianId) where.id = []; // unassigned and assigned to someone: nothing matches
  } else {
    where.status = status;
    where.technicianId = technicianId;
  }
  const categoryId = ctx.query('categoryId');
  if (categoryId) where.serviceIds = { hasAny: await serviceIdsOfCategory(ctx.store, categoryId) };
  const from = ctx.query('from');
  const to = ctx.query('to');
  if (from || to) where.scheduledStart = rangeBounds(from, to);
  return where;
}

/** One CSV cell; values that a spreadsheet would run as a formula are neutralised. */
function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function bookingsCsv(list: Booking[]): string {
  const header = ['Reference', 'Status', 'Payment status', 'Payment method', 'Customer', 'Customer phone', 'Services', 'Scheduled start', 'Scheduled end', 'Area', 'Pincode', 'Technician', 'Total (INR)', 'Created at'];
  const rows = list.map((b) => [
    b.reference, b.status, b.paymentStatus, b.paymentMethod, b.customer.name, b.customer.phone, b.items.map((i) => `${i.serviceName} x${i.quantity}`).join('; '),
    b.scheduledStart, b.scheduledEnd, b.address.area, b.address.pincode, b.technician?.name ?? '', (b.breakdown.total / 100).toFixed(2), b.createdAt,
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/* ---------------- Technicians ---------------- */
type TechnicianInput = { name?: unknown; phone?: unknown; email?: unknown; categoryIds?: unknown; serviceAreaIds?: unknown; skills?: unknown; experienceYears?: unknown };

/** Checks the editable profile fields that are present and returns them cleaned. Unknown fields are dropped. */
function technicianFields(data: TechnicianInput, errors: Record<string, string[]>): Partial<Pick<Technician, 'name' | 'email' | 'skills' | 'categoryIds' | 'serviceAreaIds' | 'experienceYears'>> {
  const out: Partial<Pick<Technician, 'name' | 'email' | 'skills' | 'categoryIds' | 'serviceAreaIds' | 'experienceYears'>> = {};
  if (data.name !== undefined) {
    if (typeof data.name === 'string' && data.name.trim()) out.name = data.name.trim(); else errors.name = ['Name is required'];
  }
  if (data.email !== undefined) {
    if (data.email === null || data.email === '') out.email = null;
    else if (typeof data.email === 'string' && /^\S+@\S+\.\S+$/.test(data.email.trim())) out.email = data.email.trim();
    else errors.email = ['Enter a valid email'];
  }
  if (data.skills !== undefined) {
    if (isStringArray(data.skills)) out.skills = data.skills; else errors.skills = ['Invalid value'];
  }
  if (data.categoryIds !== undefined) {
    if (isStringArray(data.categoryIds) && data.categoryIds.length) out.categoryIds = [...new Set(data.categoryIds)]; else errors.categoryIds = ['Pick at least one category'];
  }
  if (data.serviceAreaIds !== undefined) {
    if (isStringArray(data.serviceAreaIds) && data.serviceAreaIds.length) out.serviceAreaIds = [...new Set(data.serviceAreaIds)]; else errors.serviceAreaIds = ['Pick at least one area'];
  }
  if (data.experienceYears !== undefined) {
    if (typeof data.experienceYears === 'number' && Number.isFinite(data.experienceYears) && data.experienceYears >= 0) out.experienceYears = data.experienceYears; else errors.experienceYears = ['Invalid value'];
  }
  return out;
}

export const adminOpsRoutes: RouteDef[] = [
  /* ---------------- Dashboard ---------------- */
  route('get', '/admin/dashboard/metrics', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    return metrics(ctx.store);
  }),

  route('get', '/admin/dashboard/series/bookings', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    return series(ctx.store, ctx, 'created_at', 'count(*)', `count(*) FILTER (WHERE status = 'COMPLETED')`);
  }),

  route('get', '/admin/dashboard/series/revenue', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    return series(ctx.store, ctx, 'scheduled_end', 'COALESCE(sum(total), 0)', `COALESCE(sum(COALESCE((doc->'commission'->>'platform')::numeric, 0)), 0)`, `status = 'COMPLETED'`);
  }),

  route('get', '/admin/dashboard/categories', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    return categoryPerformance(ctx.store, ctx.query('from'), ctx.query('to'));
  }),

  route('get', '/admin/dashboard/recent-bookings', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    return ctx.store.bookings.find(undefined, { sort: 'createdAt:desc', limit: 10 });
  }),

  route('get', '/admin/dashboard/pending-approvals', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    return ctx.store.technicians.find({ kycStatus: ['SUBMITTED', 'UNDER_REVIEW'] });
  }),

  route('get', '/admin/dashboard/payments', async (ctx) => {
    await requireAdmin(ctx, 'dashboard:view');
    const params: unknown[] = [];
    const conds = [`type = 'PAYMENT'`, `status = 'SUCCESS'`];
    const { gte, lte } = rangeBounds(ctx.query('from'), ctx.query('to'));
    if (gte) { params.push(iso(gte)); conds.push(`created_at >= $${params.length}`); }
    if (lte) { params.push(iso(lte)); conds.push(`created_at <= $${params.length}`); }
    const rows = await ctx.store.sql<{ method: PaymentMethod; n: number | string; amount: number | string }>(
      `SELECT method, count(*) AS n, COALESCE(sum(amount), 0) AS amount FROM transactions WHERE ${conds.join(' AND ')} GROUP BY method ORDER BY 3 DESC, method`, params,
    );
    return rows.map((r) => ({ method: r.method, count: num(r.n), amount: num(r.amount) }));
  }),

  /* ---------------- Bookings ---------------- */
  // The mock returned a made-up link. This writes the filtered bookings (newest first, capped) to private
  // storage and returns a short-lived signed link, and records who exported customer data.
  route('get', '/admin/bookings/export', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:export');
    const { q, sort } = ctx.listQuery();
    const page = await ctx.store.bookings.list({ page: 1, pageSize: EXPORT_MAX_ROWS, q, sort }, await bookingFilters(ctx));
    const key = `exports/bookings-${Date.now()}-${randomBytes(8).toString('hex')}.csv`;
    // Byte-order mark first, so spreadsheets read the file as UTF-8.
    const data = Buffer.from(`${String.fromCharCode(0xfeff)}${bookingsCsv(page.items)}`, 'utf8');
    await ctx.services.storage.put(key, data, 'text/csv');
    ctx.store.files.add({ id: uid('file'), key, fileName: 'bookings.csv', contentType: 'text/csv', size: data.length, purpose: 'bookings-export', ownerId: admin.id, createdAt: nowIso() });
    audit(ctx, admin, 'booking.export', 'Booking', 'export', `Exported ${page.items.length} of ${page.total} bookings`);
    return { url: ctx.services.storage.signedUrl(key, PRIVATE_URL_TTL_SECONDS) };
  }),

  route('get', '/admin/bookings', async (ctx) => {
    await requireAdmin(ctx, 'bookings:view');
    return ctx.store.bookings.list(ctx.listQuery(), await bookingFilters(ctx));
  }),

  route('post', '/admin/bookings', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:create');
    const data = await ctx.body<{ customerId?: string; items?: { serviceId: string; optionIds: string[]; quantity: number }[]; addressId?: string; slotId?: string; paymentMethod?: PaymentMethod; instructions?: string; couponCode?: string }>();
    const customer = await findCustomer(ctx.store, str(data.customerId));
    const address = (await ctx.store.addresses.find({ owner: customer.id })).find((a) => a.id === data.addressId);
    if (!address) validation('Choose one of the customer\'s addresses', { addressId: ['Address not found'] });
    if (!data.paymentMethod) validation('Choose a payment method', { paymentMethod: ['Required'] });
    if (!PAYMENT_METHODS.includes(data.paymentMethod)) validation('Choose a payment method', { paymentMethod: ['Invalid'] });
    const actor = adminActor(admin);
    const lines = await linesFrom(ctx.store, Array.isArray(data.items) ? data.items : []);
    const booking = await createBooking(ctx.store, { customer, lines, address, slotId: str(data.slotId) ?? '', paymentMethod: data.paymentMethod, couponCode: str(data.couponCode), instructions: str(data.instructions), actor });
    // As in the mock, a prepaid booking made by an admin is confirmed without a payment having been verified.
    if (booking.status === 'PENDING') await transition(ctx.store, booking, 'CONFIRMED', actor, 'Created by admin');
    audit(ctx, admin, 'booking.create', 'Booking', booking.id, `Created ${booking.reference} for ${customer.name}`);
    ctx.status(201);
    return booking;
  }),

  route('get', '/admin/bookings/:id/assignment/suggestions', async (ctx) => {
    await requireAdmin(ctx, 'bookings:view');
    return suggestTechnicians(ctx.store, await findBooking(ctx.store, ctx.param('id')));
  }),

  route('post', '/admin/bookings/:id/assignment', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const { technicianId, note } = await ctx.body<{ technicianId?: string; note?: string }>();
    const t = await findTechnician(ctx.store, str(technicianId));
    await assignTechnician(ctx.store, b, t, adminActor(admin), str(note)?.trim() || undefined);
    audit(ctx, admin, 'booking.assign', 'Booking', b.id, `Assigned ${t.name} to ${b.reference}`);
    return b;
  }),

  route('delete', '/admin/bookings/:id/assignment', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const { reason } = await ctx.body<{ reason?: string }>();
    const name = b.technician?.name;
    await unassignTechnician(ctx.store, b, adminActor(admin), str(reason)?.trim() || 'Unassigned by admin');
    audit(ctx, admin, 'booking.unassign', 'Booking', b.id, `Removed ${name ?? 'technician'} from ${b.reference}`);
    return b;
  }),

  route('post', '/admin/bookings/:id/reschedule', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const { slotId, reason } = await ctx.body<{ slotId?: string; reason?: string }>();
    await rescheduleBooking(ctx.store, b, str(slotId) ?? '', adminActor(admin), str(reason)?.trim() || undefined);
    audit(ctx, admin, 'booking.reschedule', 'Booking', b.id, `Rescheduled ${b.reference}`);
    return b;
  }),

  route('post', '/admin/bookings/:id/status', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ status?: BookingStatus; note?: string }>();
    const status = str(body.status) as BookingStatus | undefined;
    const note = str(body.note);
    if (!status) validation('status is required', { status: ['Required'] });
    const actor = adminActor(admin);
    if (status === 'CANCELLED') await cancelBooking(ctx.store, b, actor, note?.trim() || 'Cancelled by admin', { refund: false, byCustomer: false });
    else if (status === 'TECHNICIAN_ASSIGNED') conflict('USE_ASSIGNMENT', 'Use the assignment endpoint to assign a technician');
    // Refund states belong to a refund transaction; setting them by hand would leave a booking no job ever settles.
    else if (status === 'REFUND_PENDING' || status === 'REFUNDED') conflict('USE_REFUND', 'Use the refund endpoint to refund a booking');
    // Sending an assigned booking back to CONFIRMED is an unassignment: free the technician and withdraw the request.
    else if (status === 'CONFIRMED' && b.technician && (b.status === 'TECHNICIAN_ASSIGNED' || b.status === 'TECHNICIAN_ACCEPTED')) await unassignTechnician(ctx.store, b, actor, note?.trim() || 'Unassigned by admin');
    else await transition(ctx.store, b, status, actor, note);
    audit(ctx, admin, 'booking.status', 'Booking', b.id, `${b.reference} moved to ${status}`);
    return b;
  }),

  route('post', '/admin/bookings/:id/cancel', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ reason?: string; refund?: boolean }>();
    const reason = str(body.reason)?.trim();
    const refund = body.refund === true;
    if (!reason) validation('A reason is required', { reason: ['Required'] });
    await cancelBooking(ctx.store, b, adminActor(admin), reason, { refund, byCustomer: false });
    audit(ctx, admin, 'booking.cancel', 'Booking', b.id, `Cancelled ${b.reference}${refund ? ' with refund' : ''}`);
    return b;
  }),

  route('post', '/admin/bookings/:id/refund', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payments:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ amount?: number; reason?: string; mode?: 'GATEWAY' | 'MANUAL'; reference?: string }>();
    const reason = str(body.reason)?.trim();
    if (!reason) validation('A reason is required', { reason: ['Required'] });
    const amount = typeof body.amount === 'number' ? body.amount : Number.NaN;
    // Money is whole paise; the range itself is checked by refundBooking().
    if (Number.isFinite(amount) && !Number.isInteger(amount)) validation('Refund amount must be between ₹1 and the paid total', { amount: ['Amount must be in whole paise'] });
    const txn = await refundBooking(ctx.store, b, amount, reason, body.mode === 'MANUAL' ? 'MANUAL' : 'GATEWAY', str(body.reference)?.trim() || undefined, adminActor(admin));
    audit(ctx, admin, 'booking.refund', 'Booking', b.id, `Refunded ₹${(txn.amount / 100).toFixed(0)} on ${b.reference}`);
    ctx.status(201);
    return txn;
  }),

  route('post', '/admin/bookings/:id/notes', async (ctx) => {
    const admin = await requireAdmin(ctx, 'bookings:edit');
    const b = await findBooking(ctx.store, ctx.param('id'));
    const note = str((await ctx.body<{ note?: string }>()).note)?.trim();
    if (!note) validation('Note cannot be empty', { note: ['Required'] });
    addTimeline(b, 'NOTE', adminActor(admin), note);
    return b;
  }),

  // Invoice files are not generated yet: like the mock, this returns the link stored on the booking or a pro-forma placeholder.
  route('get', '/admin/bookings/:id/invoice', async (ctx) => {
    await requireAdmin(ctx, 'bookings:view');
    const b = await findBooking(ctx.store, ctx.param('id'));
    return { url: b.invoiceUrl ?? `https://mock.fixit.in/invoices/${b.id}-proforma.pdf` };
  }),

  route('get', '/admin/bookings/:id', async (ctx) => {
    await requireAdmin(ctx, 'bookings:view');
    return findBooking(ctx.store, ctx.param('id'));
  }),

  /* ---------------- Customers ---------------- */
  route('get', '/admin/customers', async (ctx) => {
    await requireAdmin(ctx, 'customers:view');
    return ctx.store.customers.list(ctx.listQuery(), { status: ctx.query('status') });
  }),

  route('get', '/admin/customers/:id/bookings', async (ctx) => {
    await requireAdmin(ctx, 'customers:view');
    const c = await findCustomer(ctx.store, ctx.param('id'));
    return ctx.store.bookings.list(ctx.listQuery(), { customerId: c.id });
  }),

  route('get', '/admin/customers/:id/orders', async (ctx) => {
    await requireAdmin(ctx, 'customers:view');
    const c = await findCustomer(ctx.store, ctx.param('id'));
    return ctx.store.orders.list(ctx.listQuery(), { customerId: c.id });
  }),

  route('get', '/admin/customers/:id/transactions', async (ctx) => {
    await requireAdmin(ctx, 'customers:view');
    const c = await findCustomer(ctx.store, ctx.param('id'));
    return ctx.store.transactions.list(ctx.listQuery(), { customerId: c.id });
  }),

  route('get', '/admin/customers/:id/tickets', async (ctx) => {
    await requireAdmin(ctx, 'customers:view');
    const c = await findCustomer(ctx.store, ctx.param('id'));
    return ctx.store.tickets.find({ customerId: c.id });
  }),

  route('post', '/admin/customers/:id/status', async (ctx) => {
    const admin = await requireAdmin(ctx, 'customers:edit');
    const c = await findCustomer(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ status?: 'ACTIVE' | 'INACTIVE'; reason?: string }>();
    const status = body.status;
    const reason = str(body.reason)?.trim();
    if (status !== 'ACTIVE' && status !== 'INACTIVE') validation('status must be ACTIVE or INACTIVE', { status: ['Invalid'] });
    if (!reason) validation('A reason is required', { reason: ['Required'] });
    c.status = status;
    // A deactivated customer must not keep working sessions.
    if (status === 'INACTIVE') await revokeAllSessions(ctx.store, c.id);
    audit(ctx, admin, status === 'ACTIVE' ? 'customer.activate' : 'customer.deactivate', 'Customer', c.id, `${status === 'ACTIVE' ? 'Activated' : 'Deactivated'} ${c.name}: ${reason}`);
    return c;
  }),

  route('get', '/admin/customers/:id', async (ctx) => {
    await requireAdmin(ctx, 'customers:view');
    const c = await findCustomer(ctx.store, ctx.param('id'));
    return { ...c, addresses: await ctx.store.addresses.find({ owner: c.id }) };
  }),

  /* ---------------- Technicians ---------------- */
  route('get', '/admin/technicians', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    const categoryId = ctx.query('categoryId');
    const areaId = ctx.query('areaId');
    return ctx.store.technicians.list(ctx.listQuery(), {
      kycStatus: ctx.query('kycStatus'), online: ctx.queryBool('online'), active: ctx.queryBool('active'),
      categoryIds: categoryId ? { has: categoryId } : undefined, areaIds: areaId ? { has: areaId } : undefined,
    });
  }),

  route('post', '/admin/technicians', async (ctx) => {
    const admin = await requireAdmin(ctx, 'technicians:create');
    const data = await ctx.body<TechnicianInput>();
    const errors: Record<string, string[]> = {};
    const fields = technicianFields(data, errors);
    if (!fields.name && !errors.name) errors.name = ['Name is required'];
    const phone = (str(data.phone) ?? '').replace(/\D/g, '').replace(/^91/, '');
    if (!/^[6-9]\d{9}$/.test(phone)) errors.phone = ['Enter a valid mobile number'];
    if (!fields.categoryIds && !errors.categoryIds) errors.categoryIds = ['Pick at least one category'];
    if (!fields.serviceAreaIds && !errors.serviceAreaIds) errors.serviceAreaIds = ['Pick at least one area'];
    if (Object.keys(errors).length || !fields.name || !fields.categoryIds || !fields.serviceAreaIds) validation('Please fix the highlighted fields', errors);
    if (await ctx.store.technicians.findOne({ phone })) conflict('DUPLICATE_PHONE', 'A technician with this phone number already exists', { phone: ['Already registered'] });
    const t: Technician = {
      id: uid('tech'), name: fields.name, phone, email: fields.email ?? null, avatarUrl: null, kycStatus: 'SUBMITTED', online: false, active: false,
      skills: fields.skills ?? [], categoryIds: fields.categoryIds, serviceAreaIds: fields.serviceAreaIds, rating: 0, ratingCount: 0, jobsCompleted: 0, jobsThisMonth: 0,
      experienceYears: fields.experienceYears ?? 0, joinedAt: nowIso(), lastActiveAt: null, currentLoad: 0, bank: null, kycDocuments: [], rejectionReason: null,
    };
    ctx.store.technicians.add(t);
    audit(ctx, admin, 'technician.create', 'Technician', t.id, `Onboarded ${t.name}`);
    ctx.status(201);
    return t;
  }),

  route('patch', '/admin/technicians/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'technicians:edit');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    const errors: Record<string, string[]> = {};
    const fields = technicianFields(await ctx.body<TechnicianInput>(), errors);
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    Object.assign(t, fields);
    audit(ctx, admin, 'technician.update', 'Technician', t.id, `Updated profile of ${t.name}`);
    return t;
  }),

  // KYC files are private. The link is signed at read time, expires in ten minutes and every view is audited.
  route('get', '/admin/technicians/:id/kyc/:docId/url', async (ctx) => {
    const admin = await requireAdmin(ctx, 'technicians:view');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    const d = t.kycDocuments.find((x) => x.id === ctx.param('docId'));
    if (!d) notFound('Document');
    // Uploads are stored under kyc/<technicianId>/ with one `files` row each; only keys under that prefix are ever signed.
    const prefix = `kyc/${t.id}/`;
    const direct = await ctx.store.files.get(d.id);
    const file = direct?.key.startsWith(prefix)
      ? direct
      : (await ctx.store.files.find({ key: { like: prefix } })).find((f) => f.key.startsWith(prefix) && (f.key.includes(d.id) || f.fileName === d.fileName));
    if (!file) notFound('Document file');
    audit(ctx, admin, 'technician.kyc.view', 'Technician', t.id, `Viewed ${d.type} document of ${t.name}`);
    return { url: ctx.services.storage.signedUrl(file.key, PRIVATE_URL_TTL_SECONDS), expiresAt: iso(addMinutes(new Date(), PRIVATE_URL_TTL_SECONDS / 60)) };
  }),

  route('post', '/admin/technicians/:id/kyc/review', async (ctx) => {
    const admin = await requireAdmin(ctx, 'technicians:approve');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ decision?: 'APPROVED' | 'REJECTED'; reason?: string; documents?: { id: string; status: 'VERIFIED' | 'REJECTED'; note?: string }[] }>();
    const decision = body.decision;
    const reason = str(body.reason)?.trim();
    if (decision !== 'APPROVED' && decision !== 'REJECTED') validation('decision must be APPROVED or REJECTED', { decision: ['Invalid'] });
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(t.kycStatus)) conflict('INVALID_TRANSITION', `KYC for ${t.name} is already ${t.kycStatus}`);
    if (decision === 'REJECTED' && !reason) validation('A rejection reason is required', { reason: ['Required'] });
    const documents = body.documents ?? [];
    if (!Array.isArray(documents) || documents.some((d) => !d || typeof d !== 'object' || typeof d.id !== 'string' || (d.status !== 'VERIFIED' && d.status !== 'REJECTED') || (d.note != null && typeof d.note !== 'string'))) {
      validation('Each document needs an id and a status of VERIFIED or REJECTED', { documents: ['Invalid'] });
    }
    for (const d of documents) {
      const doc = t.kycDocuments.find((x) => x.id === d.id);
      if (!doc) continue;
      doc.status = d.status;
      if (d.note) doc.note = d.note; else delete doc.note;
    }
    if (decision === 'APPROVED') {
      for (const d of t.kycDocuments) if (d.status === 'PENDING') d.status = 'VERIFIED';
      t.kycStatus = 'APPROVED'; t.active = true; t.rejectionReason = null;
      if (t.bank) t.bank.verified = true;
      notify(ctx.store, t.id, { title: 'KYC approved', body: 'Welcome aboard! You can now go online and accept jobs.', type: 'SYSTEM' });
    } else {
      t.kycStatus = 'REJECTED'; t.active = false; t.online = false; t.rejectionReason = reason ?? null;
      notify(ctx.store, t.id, { title: 'KYC rejected', body: t.rejectionReason ?? '', type: 'SYSTEM' });
    }
    audit(ctx, admin, decision === 'APPROVED' ? 'technician.kyc.approve' : 'technician.kyc.reject', 'Technician', t.id, `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} KYC for ${t.name}${reason ? `: ${reason}` : ''}`);
    return t;
  }),

  route('post', '/admin/technicians/:id/status', async (ctx) => {
    const admin = await requireAdmin(ctx, 'technicians:edit');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    const body = await ctx.body<{ action?: 'SUSPEND' | 'REACTIVATE'; reason?: string }>();
    const action = body.action;
    const reason = str(body.reason)?.trim();
    if (!reason) validation('A reason is required', { reason: ['Required'] });
    if (action === 'SUSPEND') {
      if (t.kycStatus !== 'APPROVED') conflict('INVALID_TRANSITION', `Only approved technicians can be suspended (current: ${t.kycStatus})`);
      t.kycStatus = 'SUSPENDED'; t.active = false; t.online = false;
      // A suspended technician must not keep working sessions.
      await revokeAllSessions(ctx.store, t.id);
      // Their upcoming jobs go back to the dispatch queue. Jobs already under way (on the way, arrived, in progress) are left for an admin to handle.
      for (const b of await ctx.store.bookings.find({ technicianId: t.id, status: ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'] })) {
        await unassignTechnician(ctx.store, b, adminActor(admin), 'Technician suspended');
      }
      notify(ctx.store, t.id, { title: 'Account suspended', body: reason, type: 'SYSTEM' });
    } else if (action === 'REACTIVATE') {
      if (t.kycStatus !== 'SUSPENDED') conflict('INVALID_TRANSITION', `Only suspended technicians can be reactivated (current: ${t.kycStatus})`);
      t.kycStatus = 'APPROVED'; t.active = true;
      notify(ctx.store, t.id, { title: 'Account reactivated', body: 'You can go online and accept jobs again.', type: 'SYSTEM' });
    } else validation('action must be SUSPEND or REACTIVATE', { action: ['Invalid'] });
    audit(ctx, admin, action === 'SUSPEND' ? 'technician.suspend' : 'technician.reactivate', 'Technician', t.id, `${action === 'SUSPEND' ? 'Suspended' : 'Reactivated'} ${t.name}: ${reason}`);
    return t;
  }),

  route('get', '/admin/technicians/:id/jobs', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    return ctx.store.bookings.list(ctx.listQuery(), { technicianId: t.id });
  }),

  route('get', '/admin/technicians/:id/reviews', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    // Reviews do not carry the technician id; it comes from the booking they belong to.
    const rows = await ctx.store.sql<{ id: string }>('SELECT r.id FROM reviews r JOIN bookings b ON b.id = r.booking_id WHERE b.technician_id = $1', [t.id]);
    return ctx.store.reviews.list(ctx.listQuery(), { id: rows.map((r) => r.id) });
  }),

  route('get', '/admin/technicians/:id/earnings', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    return { summary: await earningsSummary(ctx.store, t), ledger: await ctx.store.ledger.find({ owner: t.id }, { sort: 'at:desc', limit: LEDGER_LIMIT }) };
  }),

  route('get', '/admin/technicians/:id/payouts', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    return ctx.store.payouts.find({ technicianId: t.id });
  }),

  route('get', '/admin/technicians/:id/schedule', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    const t = await findTechnician(ctx.store, ctx.param('id'));
    const day = dayBounds(ctx.query('date') ?? dateKey(new Date()));
    if (!day) return [];
    return ctx.store.bookings.find({ technicianId: t.id, scheduledStart: day, status: { ne: 'CANCELLED' } }, { sort: 'scheduledStart:asc' });
  }),

  route('get', '/admin/technicians/:id', async (ctx) => {
    await requireAdmin(ctx, 'technicians:view');
    return findTechnician(ctx.store, ctx.param('id'));
  }),

  /* ---------------- Scheduling board ---------------- */
  route('get', '/admin/scheduling/board', async (ctx) => {
    await requireAdmin(ctx, 'bookings:view');
    const categoryId = ctx.query('categoryId');
    const areaId = ctx.query('areaId');
    const techs = await ctx.store.technicians.find(
      { kycStatus: 'APPROVED', active: true, categoryIds: categoryId ? { has: categoryId } : undefined, areaIds: areaId ? { has: areaId } : undefined },
      { sort: 'seq:asc' },
    );
    const day = dayBounds(ctx.query('date') ?? dateKey(new Date()));
    const jobs = day && techs.length
      ? await ctx.store.bookings.find({ scheduledStart: day, technicianId: techs.map((t) => t.id), status: [...ASSIGNED_STATUSES, 'COMPLETED'] }, { sort: 'scheduledStart:asc' })
      : [];
    const where: Where = { scheduledStart: day, technicianId: null, status: ['PENDING', 'CONFIRMED'] };
    if (categoryId) where.serviceIds = { hasAny: await serviceIdsOfCategory(ctx.store, categoryId) };
    // Addresses carry the area name; an unknown area id matches nothing.
    if (areaId) {
      const area = await ctx.store.areas.get(areaId);
      if (area) where.area = area.name; else where.id = [];
    }
    return {
      technicians: techs.map((t) => ({ id: t.id, name: t.name, avatarUrl: t.avatarUrl ?? null, online: t.online, jobs: jobs.filter((b) => b.technician?.id === t.id) })),
      unassigned: day ? await ctx.store.bookings.find(where, { sort: 'scheduledStart:asc' }) : [],
    };
  }),
];
