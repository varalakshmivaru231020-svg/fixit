/**
 * Admin: dashboard, bookings, customers, technicians, scheduling board.
 */
import type { Booking, BookingStatus, CategoryPerformance, DashboardMetrics, PaymentMethod, SeriesPoint, Technician } from '../../types';
import { db } from '../db';
import { audit, notify, requireAdmin } from '../domain/auth';
import { ACTIVE_STATUSES, ASSIGNED_STATUSES, addTimeline, assignTechnician, cancelBooking, createBooking, findBooking, linesFrom, refundBooking, rescheduleBooking, suggestTechnicians, transition, unassignTechnician } from '../domain/bookings';
import { earningsSummary, ledgerOf } from '../domain/ledger';
import { addDays, conflict, dateKey, inRange, monthKey, notFound, paginate, parseDate, route, startOfDay, uid, validation, weekKey } from '../util';

const adminActor = (u: { name: string }) => ({ type: 'ADMIN' as const, name: u.name });

export function findTechnician(id: string): Technician {
  const t = db.technicians.find((x) => x.id === id);
  if (!t) notFound('Technician');
  return t;
}
function findCustomer(id: string) {
  const c = db.customers.find((x) => x.id === id);
  if (!c) notFound('Customer');
  return c;
}

/* ---------------- Dashboard ---------------- */
function metrics(): DashboardMetrics {
  const today = dateKey(new Date());
  const yesterday = dateKey(addDays(new Date(), -1));
  const month = monthKey(new Date());
  const completed = db.bookings.filter((b) => b.status === 'COMPLETED');
  const completedToday = completed.filter((b) => dateKey(b.scheduledEnd) === today);
  const completedMonth = completed.filter((b) => monthKey(b.scheduledEnd) === month);
  const sum = (list: Booking[], f: (b: Booking) => number) => list.reduce((s, b) => s + f(b), 0);
  const pendingPayouts = db.payouts.filter((p) => p.status === 'PENDING');
  const ordersToday = db.orders.filter((o) => dateKey(o.createdAt) === today && o.status !== 'CANCELLED');
  return {
    customers: db.customers.length, technicians: db.technicians.length,
    activeTechnicians: db.technicians.filter((t) => t.kycStatus === 'APPROVED' && t.active).length,
    onlineTechnicians: db.technicians.filter((t) => t.online).length,
    pendingApprovals: db.technicians.filter((t) => t.kycStatus === 'SUBMITTED' || t.kycStatus === 'UNDER_REVIEW').length,
    bookingsTotal: db.bookings.length,
    bookingsToday: db.bookings.filter((b) => dateKey(b.scheduledStart) === today).length,
    bookingsTodayDelta: db.bookings.filter((b) => dateKey(b.scheduledStart) === today).length - db.bookings.filter((b) => dateKey(b.scheduledStart) === yesterday).length,
    unassignedBookings: db.bookings.filter((b) => ['PENDING', 'CONFIRMED'].includes(b.status) && !b.technician).length,
    pendingBookings: db.bookings.filter((b) => b.status === 'PENDING').length,
    completedBookings: completed.length,
    cancelledBookings: db.bookings.filter((b) => ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(b.status)).length,
    revenueToday: sum(completedToday, (b) => b.breakdown.total), revenueMonth: sum(completedMonth, (b) => b.breakdown.total),
    commissionToday: sum(completedToday, (b) => b.commission?.platform ?? 0), commissionMonth: sum(completedMonth, (b) => b.commission?.platform ?? 0),
    technicianEarningsMonth: sum(completedMonth, (b) => b.commission?.technician ?? 0),
    pendingPayouts: pendingPayouts.reduce((s, p) => s + p.amount, 0), pendingPayoutCount: pendingPayouts.length,
    products: db.products.length, lowStockProducts: db.products.filter((p) => p.active && p.stock <= p.lowStockThreshold).length,
    productSalesToday: ordersToday.reduce((s, o) => s + o.total, 0), ordersToday: ordersToday.length,
  };
}

export function bucketKey(range: 'daily' | 'weekly' | 'monthly', at: string) {
  return range === 'daily' ? dateKey(at) : range === 'weekly' ? weekKey(at) : `${monthKey(at)}-01`;
}
export function buckets(range: 'daily' | 'weekly' | 'monthly', from: Date, to: Date): string[] {
  const keys: string[] = [];
  const cur = startOfDay(from);
  const end = startOfDay(to).getTime();
  const seen = new Set<string>();
  while (cur.getTime() <= end) { const k = bucketKey(range, cur.toISOString()); if (!seen.has(k)) { seen.add(k); keys.push(k); } cur.setDate(cur.getDate() + 1); }
  return keys;
}
function defaultRange(range: 'daily' | 'weekly' | 'monthly', from?: string, to?: string) {
  const end = parseDate(to, new Date());
  const start = parseDate(from, addDays(end, range === 'daily' ? -29 : range === 'weekly' ? -12 * 7 : -180));
  return { start, end };
}
function series(range: 'daily' | 'weekly' | 'monthly', from: string | undefined, to: string | undefined, pick: (b: Booking) => { date: string; value: number; secondary: number } | null): SeriesPoint[] {
  const { start, end } = defaultRange(range, from, to);
  const map = new Map<string, SeriesPoint>();
  for (const k of buckets(range, start, end)) map.set(k, { date: parseDate(k, new Date()).toISOString(), value: 0, secondary: 0 });
  for (const b of db.bookings) {
    const p = pick(b); if (!p) continue;
    const k = bucketKey(range, p.date);
    const pt = map.get(k); if (!pt) continue;
    pt.value += p.value; pt.secondary = (pt.secondary ?? 0) + p.secondary;
  }
  return [...map.values()];
}
const rangeOf = (ctx: { query(n: string): string | undefined }) => (['daily', 'weekly', 'monthly'].includes(ctx.query('range') ?? '') ? ctx.query('range') : 'daily') as 'daily' | 'weekly' | 'monthly';

export function categoryPerformance(from?: string, to?: string): CategoryPerformance[] {
  return db.categories.map((c) => {
    const list = db.bookings.filter((b) => inRange(b.scheduledStart, from, to) && b.items.some((i) => db.services.find((s) => s.id === i.serviceId)?.categoryId === c.id));
    const done = list.filter((b) => b.status === 'COMPLETED');
    const cancelled = list.filter((b) => ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(b.status));
    return { categoryId: c.id, name: c.name, bookings: list.length, revenue: done.reduce((s, b) => s + b.breakdown.total, 0), completionRate: done.length + cancelled.length ? Math.round((done.length / (done.length + cancelled.length)) * 1000) / 10 : 0 };
  }).sort((a, b) => b.revenue - a.revenue);
}

export const adminDashboardHandlers = [
  route('get', '/admin/dashboard/metrics', (ctx) => { requireAdmin(ctx, 'dashboard:view'); return metrics(); }),
  route('get', '/admin/dashboard/series/bookings', (ctx) => { requireAdmin(ctx, 'dashboard:view'); return series(rangeOf(ctx), ctx.query('from'), ctx.query('to'), (b) => ({ date: b.createdAt, value: 1, secondary: b.status === 'COMPLETED' ? 1 : 0 })); }),
  route('get', '/admin/dashboard/series/revenue', (ctx) => { requireAdmin(ctx, 'dashboard:view'); return series(rangeOf(ctx), ctx.query('from'), ctx.query('to'), (b) => (b.status === 'COMPLETED' ? { date: b.scheduledEnd, value: b.breakdown.total, secondary: b.commission?.platform ?? 0 } : null)); }),
  route('get', '/admin/dashboard/categories', (ctx) => { requireAdmin(ctx, 'dashboard:view'); return categoryPerformance(ctx.query('from'), ctx.query('to')); }),
  route('get', '/admin/dashboard/recent-bookings', (ctx) => { requireAdmin(ctx, 'dashboard:view'); return [...db.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10); }),
  route('get', '/admin/dashboard/pending-approvals', (ctx) => { requireAdmin(ctx, 'dashboard:view'); return db.technicians.filter((t) => t.kycStatus === 'SUBMITTED' || t.kycStatus === 'UNDER_REVIEW'); }),
  route('get', '/admin/dashboard/payments', (ctx) => {
    requireAdmin(ctx, 'dashboard:view');
    const from = ctx.query('from'); const to = ctx.query('to');
    const map = new Map<PaymentMethod, { method: PaymentMethod; count: number; amount: number }>();
    for (const t of db.transactions) if (t.type === 'PAYMENT' && t.status === 'SUCCESS' && inRange(t.createdAt, from, to)) { const e = map.get(t.method) ?? { method: t.method, count: 0, amount: 0 }; e.count += 1; e.amount += t.amount; map.set(t.method, e); }
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }),
];

/* ---------------- Bookings ---------------- */
export const adminBookingHandlers = [
  route('get', '/admin/bookings/export', (ctx) => { requireAdmin(ctx, 'bookings:export'); return { url: `https://mock.fixit.in/exports/bookings-${Date.now()}.csv` }; }),
  route('get', '/admin/bookings', (ctx) => {
    requireAdmin(ctx, 'bookings:view');
    let list = [...db.bookings];
    const status = ctx.query('status');
    if (status === 'unassigned') list = list.filter((b) => ['PENDING', 'CONFIRMED'].includes(b.status) && !b.technician);
    else if (status) list = list.filter((b) => b.status === status);
    const ps = ctx.query('paymentStatus'); if (ps) list = list.filter((b) => b.paymentStatus === ps);
    const tid = ctx.query('technicianId'); if (tid) list = list.filter((b) => b.technician?.id === tid);
    const cid = ctx.query('categoryId'); if (cid) list = list.filter((b) => b.items.some((i) => db.services.find((s) => s.id === i.serviceId)?.categoryId === cid));
    const from = ctx.query('from'); const to = ctx.query('to'); if (from || to) list = list.filter((b) => inRange(b.scheduledStart, from, to));
    const custId = ctx.query('customerId'); if (custId) list = list.filter((b) => b.customer.id === custId);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/bookings', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:create');
    const data = await ctx.body<{ customerId?: string; items?: { serviceId: string; optionIds: string[]; quantity: number }[]; addressId?: string; slotId?: string; paymentMethod?: PaymentMethod; instructions?: string; couponCode?: string }>();
    const customer = findCustomer(data.customerId ?? '');
    const address = (db.addresses[customer.id] ?? []).find((a) => a.id === data.addressId);
    if (!address) validation('Choose one of the customer\'s addresses', { addressId: ['Address not found'] });
    if (!data.paymentMethod) validation('Choose a payment method', { paymentMethod: ['Required'] });
    const booking = createBooking({ customer, lines: linesFrom(data.items ?? []), address, slotId: data.slotId ?? '', paymentMethod: data.paymentMethod, couponCode: data.couponCode, instructions: data.instructions, actor: adminActor(u) });
    if (booking.status === 'PENDING') transition(booking, 'CONFIRMED', adminActor(u), 'Created by admin');
    audit(u, 'booking.create', 'Booking', booking.id, `Created ${booking.reference} for ${customer.name}`);
    ctx.status(201);
    return booking;
  }),
  route('get', '/admin/bookings/:id/assignment/suggestions', (ctx) => { requireAdmin(ctx, 'bookings:view'); return suggestTechnicians(findBooking(ctx.param('id'))); }),
  route('post', '/admin/bookings/:id/assignment', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:edit');
    const b = findBooking(ctx.param('id'));
    const { technicianId, note } = await ctx.body<{ technicianId?: string; note?: string }>();
    const t = findTechnician(technicianId ?? '');
    assignTechnician(b, t, adminActor(u), note);
    audit(u, 'booking.assign', 'Booking', b.id, `Assigned ${t.name} to ${b.reference}`);
    return b;
  }),
  route('delete', '/admin/bookings/:id/assignment', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:edit');
    const b = findBooking(ctx.param('id'));
    const { reason } = await ctx.body<{ reason?: string }>();
    const name = b.technician?.name;
    unassignTechnician(b, adminActor(u), reason?.trim() || 'Unassigned by admin');
    audit(u, 'booking.unassign', 'Booking', b.id, `Removed ${name ?? 'technician'} from ${b.reference}`);
    return b;
  }),
  route('post', '/admin/bookings/:id/reschedule', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:edit');
    const b = findBooking(ctx.param('id'));
    const { slotId, reason } = await ctx.body<{ slotId?: string; reason?: string }>();
    rescheduleBooking(b, slotId ?? '', adminActor(u), reason);
    audit(u, 'booking.reschedule', 'Booking', b.id, `Rescheduled ${b.reference}`);
    return b;
  }),
  route('post', '/admin/bookings/:id/status', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:edit');
    const b = findBooking(ctx.param('id'));
    const { status, note } = await ctx.body<{ status?: BookingStatus; note?: string }>();
    if (!status) validation('status is required', { status: ['Required'] });
    if (status === 'CANCELLED') cancelBooking(b, adminActor(u), note?.trim() || 'Cancelled by admin', { refund: false, byCustomer: false });
    else if (status === 'TECHNICIAN_ASSIGNED') conflict('USE_ASSIGNMENT', 'Use the assignment endpoint to assign a technician');
    else transition(b, status, adminActor(u), note);
    audit(u, 'booking.status', 'Booking', b.id, `${b.reference} moved to ${status}`);
    return b;
  }),
  route('post', '/admin/bookings/:id/cancel', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:edit');
    const b = findBooking(ctx.param('id'));
    const { reason, refund } = await ctx.body<{ reason?: string; refund?: boolean }>();
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    cancelBooking(b, adminActor(u), reason.trim(), { refund: !!refund, byCustomer: false });
    audit(u, 'booking.cancel', 'Booking', b.id, `Cancelled ${b.reference}${refund ? ' with refund' : ''}`);
    return b;
  }),
  route('post', '/admin/bookings/:id/refund', async (ctx) => {
    const u = requireAdmin(ctx, 'payments:edit');
    const b = findBooking(ctx.param('id'));
    const { amount, reason, mode, reference } = await ctx.body<{ amount?: number; reason?: string; mode?: 'GATEWAY' | 'MANUAL'; reference?: string }>();
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    const txn = refundBooking(b, Number(amount), reason.trim(), mode === 'MANUAL' ? 'MANUAL' : 'GATEWAY', reference, adminActor(u));
    audit(u, 'booking.refund', 'Booking', b.id, `Refunded ₹${(txn.amount / 100).toFixed(0)} on ${b.reference}`);
    ctx.status(201);
    return txn;
  }),
  route('post', '/admin/bookings/:id/notes', async (ctx) => {
    const u = requireAdmin(ctx, 'bookings:edit');
    const b = findBooking(ctx.param('id'));
    const { note } = await ctx.body<{ note?: string }>();
    if (!note?.trim()) validation('Note cannot be empty', { note: ['Required'] });
    addTimeline(b, 'NOTE', adminActor(u), note.trim());
    return b;
  }),
  route('get', '/admin/bookings/:id/invoice', (ctx) => { requireAdmin(ctx, 'bookings:view'); const b = findBooking(ctx.param('id')); return { url: b.invoiceUrl ?? `https://mock.fixit.in/invoices/${b.id}-proforma.pdf` }; }),
  route('get', '/admin/bookings/:id', (ctx) => { requireAdmin(ctx, 'bookings:view'); return findBooking(ctx.param('id')); }),
];

/* ---------------- Customers ---------------- */
export const adminCustomerHandlers = [
  route('get', '/admin/customers', (ctx) => {
    requireAdmin(ctx, 'customers:view');
    let list = db.customers;
    const status = ctx.query('status'); if (status) list = list.filter((c) => c.status === status);
    return paginate(list, ctx.url);
  }),
  route('get', '/admin/customers/:id/bookings', (ctx) => { requireAdmin(ctx, 'customers:view'); const c = findCustomer(ctx.param('id')); return paginate(db.bookings.filter((b) => b.customer.id === c.id), ctx.url); }),
  route('get', '/admin/customers/:id/orders', (ctx) => { requireAdmin(ctx, 'customers:view'); const c = findCustomer(ctx.param('id')); return paginate(db.orders.filter((o) => o.customer.id === c.id), ctx.url); }),
  route('get', '/admin/customers/:id/transactions', (ctx) => { requireAdmin(ctx, 'customers:view'); const c = findCustomer(ctx.param('id')); return paginate(db.transactions.filter((t) => t.customer.id === c.id), ctx.url); }),
  route('get', '/admin/customers/:id/tickets', (ctx) => { requireAdmin(ctx, 'customers:view'); const c = findCustomer(ctx.param('id')); return db.tickets.filter((t) => t.customer.id === c.id); }),
  route('post', '/admin/customers/:id/status', async (ctx) => {
    const u = requireAdmin(ctx, 'customers:edit');
    const c = findCustomer(ctx.param('id'));
    const { status, reason } = await ctx.body<{ status?: 'ACTIVE' | 'INACTIVE'; reason?: string }>();
    if (status !== 'ACTIVE' && status !== 'INACTIVE') validation('status must be ACTIVE or INACTIVE', { status: ['Invalid'] });
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    c.status = status;
    audit(u, status === 'ACTIVE' ? 'customer.activate' : 'customer.deactivate', 'Customer', c.id, `${status === 'ACTIVE' ? 'Activated' : 'Deactivated'} ${c.name}: ${reason}`);
    return c;
  }),
  route('get', '/admin/customers/:id', (ctx) => { requireAdmin(ctx, 'customers:view'); const c = findCustomer(ctx.param('id')); return { ...c, addresses: db.addresses[c.id] ?? [] }; }),
];

/* ---------------- Technicians ---------------- */
export const adminTechnicianHandlers = [
  route('get', '/admin/technicians', (ctx) => {
    requireAdmin(ctx, 'technicians:view');
    let list = db.technicians;
    const kyc = ctx.query('kycStatus'); if (kyc) list = list.filter((t) => t.kycStatus === kyc);
    const online = ctx.queryBool('online'); if (online !== undefined) list = list.filter((t) => t.online === online);
    const cat = ctx.query('categoryId'); if (cat) list = list.filter((t) => t.categoryIds.includes(cat));
    const area = ctx.query('areaId'); if (area) list = list.filter((t) => t.serviceAreaIds.includes(area));
    const active = ctx.queryBool('active'); if (active !== undefined) list = list.filter((t) => t.active === active);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/technicians', async (ctx) => {
    const u = requireAdmin(ctx, 'technicians:create');
    const data = await ctx.body<{ name?: string; phone?: string; email?: string; categoryIds?: string[]; serviceAreaIds?: string[]; skills?: string[]; experienceYears?: number }>();
    const errors: Record<string, string[]> = {};
    if (!data.name?.trim()) errors.name = ['Name is required'];
    const phone = (data.phone ?? '').replace(/\D/g, '').replace(/^91/, '');
    if (!/^[6-9]\d{9}$/.test(phone)) errors.phone = ['Enter a valid mobile number'];
    if (!data.categoryIds?.length) errors.categoryIds = ['Pick at least one category'];
    if (!data.serviceAreaIds?.length) errors.serviceAreaIds = ['Pick at least one area'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    if (db.technicians.some((t) => t.phone === phone)) conflict('DUPLICATE_PHONE', 'A technician with this phone number already exists', { phone: ['Already registered'] });
    const t: Technician = {
      id: uid('tech'), name: (data.name as string).trim(), phone, email: data.email || null, avatarUrl: null, kycStatus: 'SUBMITTED', online: false, active: false,
      skills: data.skills ?? [], categoryIds: data.categoryIds as string[], serviceAreaIds: data.serviceAreaIds as string[], rating: 0, ratingCount: 0, jobsCompleted: 0, jobsThisMonth: 0,
      experienceYears: data.experienceYears ?? 0, joinedAt: new Date().toISOString(), lastActiveAt: null, currentLoad: 0, bank: null, kycDocuments: [], rejectionReason: null,
    };
    db.technicians.unshift(t);
    audit(u, 'technician.create', 'Technician', t.id, `Onboarded ${t.name}`);
    ctx.status(201);
    return t;
  }),
  route('patch', '/admin/technicians/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'technicians:edit');
    const t = findTechnician(ctx.param('id'));
    const data = await ctx.body<Partial<Pick<Technician, 'name' | 'email' | 'skills' | 'categoryIds' | 'serviceAreaIds' | 'experienceYears'>>>();
    Object.assign(t, data);
    audit(u, 'technician.update', 'Technician', t.id, `Updated profile of ${t.name}`);
    return t;
  }),
  route('get', '/admin/technicians/:id/kyc/:docId/url', (ctx) => {
    requireAdmin(ctx, 'technicians:view');
    const t = findTechnician(ctx.param('id'));
    const d = t.kycDocuments.find((x) => x.id === ctx.param('docId'));
    if (!d) notFound('Document');
    return { url: `https://picsum.photos/seed/${d.id}/800/1100`, expiresAt: addDays(new Date(), 0).toISOString().replace(/T.*/, `T${new Date(Date.now() + 600_000).toISOString().slice(11)}`) };
  }),
  route('post', '/admin/technicians/:id/kyc/review', async (ctx) => {
    const u = requireAdmin(ctx, 'technicians:approve');
    const t = findTechnician(ctx.param('id'));
    const { decision, reason, documents } = await ctx.body<{ decision?: 'APPROVED' | 'REJECTED'; reason?: string; documents?: { id: string; status: 'VERIFIED' | 'REJECTED'; note?: string }[] }>();
    if (decision !== 'APPROVED' && decision !== 'REJECTED') validation('decision must be APPROVED or REJECTED', { decision: ['Invalid'] });
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(t.kycStatus)) conflict('INVALID_TRANSITION', `KYC for ${t.name} is already ${t.kycStatus}`);
    if (decision === 'REJECTED' && !reason?.trim()) validation('A rejection reason is required', { reason: ['Required'] });
    for (const d of documents ?? []) { const doc = t.kycDocuments.find((x) => x.id === d.id); if (doc) { doc.status = d.status; doc.note = d.note; } }
    if (decision === 'APPROVED') {
      for (const d of t.kycDocuments) if (d.status === 'PENDING') d.status = 'VERIFIED';
      t.kycStatus = 'APPROVED'; t.active = true; t.rejectionReason = null; if (t.bank) t.bank.verified = true;
      notify(t.id, { title: 'KYC approved', body: 'Welcome aboard! You can now go online and accept jobs.', type: 'SYSTEM' });
    } else {
      t.kycStatus = 'REJECTED'; t.active = false; t.rejectionReason = reason?.trim() ?? null;
      notify(t.id, { title: 'KYC rejected', body: t.rejectionReason ?? '', type: 'SYSTEM' });
    }
    audit(u, decision === 'APPROVED' ? 'technician.kyc.approve' : 'technician.kyc.reject', 'Technician', t.id, `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} KYC for ${t.name}${reason ? `: ${reason}` : ''}`);
    return t;
  }),
  route('post', '/admin/technicians/:id/status', async (ctx) => {
    const u = requireAdmin(ctx, 'technicians:edit');
    const t = findTechnician(ctx.param('id'));
    const { action, reason } = await ctx.body<{ action?: 'SUSPEND' | 'REACTIVATE'; reason?: string }>();
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    if (action === 'SUSPEND') {
      if (t.kycStatus !== 'APPROVED') conflict('INVALID_TRANSITION', `Only approved technicians can be suspended (current: ${t.kycStatus})`);
      t.kycStatus = 'SUSPENDED'; t.active = false; t.online = false;
      notify(t.id, { title: 'Account suspended', body: reason, type: 'SYSTEM' });
    } else if (action === 'REACTIVATE') {
      if (t.kycStatus !== 'SUSPENDED') conflict('INVALID_TRANSITION', `Only suspended technicians can be reactivated (current: ${t.kycStatus})`);
      t.kycStatus = 'APPROVED'; t.active = true;
      notify(t.id, { title: 'Account reactivated', body: 'You can go online and accept jobs again.', type: 'SYSTEM' });
    } else validation('action must be SUSPEND or REACTIVATE', { action: ['Invalid'] });
    audit(u, action === 'SUSPEND' ? 'technician.suspend' : 'technician.reactivate', 'Technician', t.id, `${action === 'SUSPEND' ? 'Suspended' : 'Reactivated'} ${t.name}: ${reason}`);
    return t;
  }),
  route('get', '/admin/technicians/:id/jobs', (ctx) => { requireAdmin(ctx, 'technicians:view'); const t = findTechnician(ctx.param('id')); return paginate(db.bookings.filter((b) => b.technician?.id === t.id), ctx.url); }),
  route('get', '/admin/technicians/:id/reviews', (ctx) => { requireAdmin(ctx, 'technicians:view'); const t = findTechnician(ctx.param('id')); return paginate(db.bookings.filter((b) => b.technician?.id === t.id && b.review).map((b) => b.review as NonNullable<Booking['review']>), ctx.url); }),
  route('get', '/admin/technicians/:id/earnings', (ctx) => { requireAdmin(ctx, 'technicians:view'); const t = findTechnician(ctx.param('id')); return { summary: earningsSummary(t), ledger: [...ledgerOf(t.id)].reverse() }; }),
  route('get', '/admin/technicians/:id/payouts', (ctx) => { requireAdmin(ctx, 'technicians:view'); const t = findTechnician(ctx.param('id')); return db.payouts.filter((p) => p.technician.id === t.id); }),
  route('get', '/admin/technicians/:id/schedule', (ctx) => {
    requireAdmin(ctx, 'technicians:view');
    const t = findTechnician(ctx.param('id'));
    const date = ctx.query('date') ?? dateKey(new Date());
    return db.bookings.filter((b) => b.technician?.id === t.id && dateKey(b.scheduledStart) === date && b.status !== 'CANCELLED').sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
  }),
  route('get', '/admin/technicians/:id', (ctx) => { requireAdmin(ctx, 'technicians:view'); return findTechnician(ctx.param('id')); }),
];

/* ---------------- Scheduling board ---------------- */
export const adminSchedulingHandlers = [
  route('get', '/admin/scheduling/board', (ctx) => {
    requireAdmin(ctx, 'bookings:view');
    const date = ctx.query('date') ?? dateKey(new Date());
    const cat = ctx.query('categoryId'); const area = ctx.query('areaId');
    const techs = db.technicians.filter((t) => t.kycStatus === 'APPROVED' && t.active && (!cat || t.categoryIds.includes(cat)) && (!area || t.serviceAreaIds.includes(area)));
    const dayBookings = db.bookings.filter((b) => dateKey(b.scheduledStart) === date && ACTIVE_STATUSES.concat('COMPLETED').includes(b.status));
    return {
      technicians: techs.map((t) => ({ id: t.id, name: t.name, avatarUrl: t.avatarUrl ?? null, online: t.online, jobs: dayBookings.filter((b) => b.technician?.id === t.id && (ASSIGNED_STATUSES.includes(b.status) || b.status === 'COMPLETED')).sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)) })),
      unassigned: dayBookings.filter((b) => !b.technician && ['PENDING', 'CONFIRMED'].includes(b.status) && (!cat || b.items.some((i) => db.services.find((s) => s.id === i.serviceId)?.categoryId === cat)) && (!area || db.areas.find((a) => a.id === area)?.name === b.address.area)).sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)),
    };
  }),
];
