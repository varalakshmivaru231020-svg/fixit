/**
 * Admin: payments, payouts, reports.
 */
import type { Booking, SeriesPoint, TechnicianPerformance } from '../../types';
import { db } from '../db';
import { audit, requireAdmin } from '../domain/auth';
import { approvePayout, findPayout, ledgerOf, markPayoutPaid, postLedger, rejectPayout } from '../domain/ledger';
import { addDays, dateKey, inRange, monthKey, notFound, paginate, parseDate, route, validation, weekKey } from '../util';
import { buckets, bucketKey, categoryPerformance, findTechnician } from './admin-ops';

export const adminPaymentHandlers = [
  route('get', '/admin/payments/export', (ctx) => { requireAdmin(ctx, 'payments:export'); return { url: `https://mock.fixit.in/exports/payments-${Date.now()}.csv` }; }),
  route('post', '/admin/payments/reconcile', async (ctx) => {
    const u = requireAdmin(ctx, 'payments:edit');
    const { from, to } = await ctx.body<{ from?: string; to?: string }>();
    if (!from || !to) validation('from and to are required', { from: ['Required'], to: ['Required'] });
    const list = db.transactions.filter((t) => t.type === 'PAYMENT' && inRange(t.createdAt, from, to) && t.method !== 'PAY_AFTER_SERVICE');
    const mismatched = list.filter((t) => t.status === 'FAILED').slice(0, 3).map((t) => ({ transactionId: t.id, reason: 'Gateway reports captured; local status FAILED' }));
    audit(u, 'payments.reconcile', 'Transaction', '*', `Reconciled ${list.length} transactions (${mismatched.length} mismatched)`);
    return { matched: list.length - mismatched.length, mismatched };
  }),
  route('get', '/admin/payments', (ctx) => {
    requireAdmin(ctx, 'payments:view');
    let list = db.transactions;
    const status = ctx.query('status'); if (status) list = list.filter((t) => t.status === status);
    const method = ctx.query('method'); if (method) list = list.filter((t) => t.method === method);
    const type = ctx.query('type'); if (type) list = list.filter((t) => t.type === type);
    const from = ctx.query('from'); const to = ctx.query('to'); if (from || to) list = list.filter((t) => inRange(t.createdAt, from, to));
    return paginate(list, ctx.url);
  }),
  route('get', '/admin/payments/:id', (ctx) => {
    requireAdmin(ctx, 'payments:view');
    const t = db.transactions.find((x) => x.id === ctx.param('id') || x.reference === ctx.param('id'));
    if (!t) notFound('Transaction');
    const at = new Date(t.createdAt).getTime();
    const webhookEvents = t.method === 'PAY_AFTER_SERVICE' ? [] : [
      { id: `${t.id}_evt1`, event: t.type === 'REFUND' ? 'refund.created' : 'payment.authorized', at: new Date(at - 2000).toISOString(), verified: true },
      { id: `${t.id}_evt2`, event: t.type === 'REFUND' ? (t.status === 'SUCCESS' ? 'refund.processed' : 'refund.pending') : t.status === 'FAILED' ? 'payment.failed' : 'payment.captured', at: t.createdAt, verified: t.status !== 'FAILED' },
    ];
    return { ...t, webhookEvents };
  }),
];

export const adminPayoutHandlers = [
  route('get', '/admin/payouts/summary', (ctx) => {
    requireAdmin(ctx, 'payouts:view');
    const pending = db.payouts.filter((p) => p.status === 'PENDING');
    const month = monthKey(new Date());
    const all = Object.values(db.ledger).flat();
    return {
      pendingAmount: pending.reduce((s, p) => s + p.amount, 0), pendingCount: pending.length,
      paidThisMonth: db.payouts.filter((p) => p.status === 'PAID' && p.processedAt && monthKey(p.processedAt) === month).reduce((s, p) => s + p.amount, 0),
      totalEarnings: all.filter((e) => e.type === 'CREDIT' || e.type === 'INCENTIVE').reduce((s, e) => s + e.amount, 0),
      totalDeductions: -all.filter((e) => e.type === 'COMMISSION' || (e.type === 'ADJUSTMENT' && e.amount < 0)).reduce((s, e) => s + e.amount, 0),
    };
  }),
  route('get', '/admin/payouts/ledger/:technicianId', (ctx) => { requireAdmin(ctx, 'payouts:view'); const t = findTechnician(ctx.param('technicianId')); return paginate([...ledgerOf(t.id)].reverse(), ctx.url); }),
  route('post', '/admin/payouts/ledger/:technicianId/adjustments', async (ctx) => {
    const u = requireAdmin(ctx, 'payouts:edit');
    const t = findTechnician(ctx.param('technicianId'));
    const { amount, reason } = await ctx.body<{ amount?: number; reason?: string }>();
    if (!Number.isFinite(amount) || amount === 0) validation('Enter a non-zero amount (negative to deduct)', { amount: ['Invalid'] });
    if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
    const entry = postLedger(t.id, { type: 'ADJUSTMENT', description: `Adjustment: ${reason.trim()}`, amount: amount as number });
    audit(u, 'ledger.adjust', 'Technician', t.id, `Adjusted ${t.name} by ₹${((amount as number) / 100).toFixed(0)}: ${reason}`);
    ctx.status(201);
    return entry;
  }),
  route('get', '/admin/payouts', (ctx) => {
    requireAdmin(ctx, 'payouts:view');
    let list = db.payouts;
    const status = ctx.query('status'); if (status) list = list.filter((p) => p.status === status);
    const tid = ctx.query('technicianId'); if (tid) list = list.filter((p) => p.technician.id === tid);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/payouts/:id/approve', (ctx) => {
    const u = requireAdmin(ctx, 'payouts:approve');
    const p = approvePayout(findPayout(ctx.param('id')));
    audit(u, 'payout.approve', 'Payout', p.id, `Approved payout of ₹${(p.amount / 100).toFixed(0)} to ${p.technician.name}`);
    return p;
  }),
  route('post', '/admin/payouts/:id/reject', async (ctx) => {
    const u = requireAdmin(ctx, 'payouts:approve');
    const { reason } = await ctx.body<{ reason?: string }>();
    const p = rejectPayout(findPayout(ctx.param('id')), reason ?? '');
    audit(u, 'payout.reject', 'Payout', p.id, `Rejected payout to ${p.technician.name}: ${reason}`);
    return p;
  }),
  route('post', '/admin/payouts/:id/paid', async (ctx) => {
    const u = requireAdmin(ctx, 'payouts:edit');
    const { reference, paidAt } = await ctx.body<{ reference?: string; paidAt?: string }>();
    const p = markPayoutPaid(findPayout(ctx.param('id')), reference ?? '', paidAt ?? '');
    audit(u, 'payout.paid', 'Payout', p.id, `Marked payout to ${p.technician.name} as paid (${reference})`);
    return p;
  }),
  route('get', '/admin/payouts/:id', (ctx) => { requireAdmin(ctx, 'payouts:view'); const p = findPayout(ctx.param('id')); return { ...p, ledger: [...ledgerOf(p.technician.id)].reverse() }; }),
];

/* ---------------- Reports ---------------- */
type Column = { key: string; label: string; type: 'text' | 'number' | 'money' | 'date' | 'percent' };
type Row = Record<string, string | number>;
interface Report { columns: Column[]; rows: Row[]; totals?: Record<string, number>; series?: SeriesPoint[] }
const col = (key: string, label: string, type: Column['type'] = 'text'): Column => ({ key, label, type });
const sumCol = (rows: Row[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + Number(r[k] ?? 0), 0)]));
const serviceOf = (b: Booking) => b.items.map((i) => i.serviceName).join(', ');
const categoryOf = (b: Booking) => db.categories.find((c) => c.id === db.services.find((s) => s.id === b.items[0]?.serviceId)?.categoryId)?.name ?? '';

function groupSeries(items: { at: string; value: number; secondary?: number }[], groupBy: 'day' | 'week' | 'month', from: Date, to: Date): SeriesPoint[] {
  const range = groupBy === 'day' ? 'daily' : groupBy === 'week' ? 'weekly' : 'monthly';
  const map = new Map<string, SeriesPoint>();
  for (const k of buckets(range, from, to)) map.set(k, { date: parseDate(k, new Date()).toISOString(), value: 0, secondary: 0 });
  for (const it of items) { const p = map.get(bucketKey(range, it.at)); if (p) { p.value += it.value; p.secondary = (p.secondary ?? 0) + (it.secondary ?? 0); } }
  return [...map.values()];
}
const keyFor = (groupBy: 'day' | 'week' | 'month', at: string) => (groupBy === 'day' ? dateKey(at) : groupBy === 'week' ? `Week of ${weekKey(at)}` : monthKey(at));

export function runReport(type: string, from: string, to: string, groupBy: 'day' | 'week' | 'month'): Report {
  const fromD = parseDate(from, addDays(new Date(), -30));
  const toD = parseDate(to, new Date());
  const inR = (at: string) => inRange(at, from, to);
  const bookings = db.bookings.filter((b) => inR(b.scheduledStart));
  const completed = bookings.filter((b) => b.status === 'COMPLETED');
  switch (type) {
    case 'bookings': {
      const rows: Row[] = bookings.map((b) => ({ reference: b.reference, date: b.scheduledStart, customer: b.customer.name, service: serviceOf(b), category: categoryOf(b), technician: b.technician?.name ?? '', status: b.status, paymentStatus: b.paymentStatus, amount: b.breakdown.total }));
      return { columns: [col('reference', 'Reference'), col('date', 'Scheduled', 'date'), col('customer', 'Customer'), col('service', 'Service'), col('category', 'Category'), col('technician', 'Technician'), col('status', 'Status'), col('paymentStatus', 'Payment'), col('amount', 'Amount', 'money')], rows, totals: { ...sumCol(rows, ['amount']), count: rows.length }, series: groupSeries(bookings.map((b) => ({ at: b.scheduledStart, value: 1, secondary: b.status === 'COMPLETED' ? 1 : 0 })), groupBy, fromD, toD) };
    }
    case 'revenue': {
      const groups = new Map<string, Row>();
      for (const b of completed) { const k = keyFor(groupBy, b.scheduledEnd); const r = groups.get(k) ?? { period: k, bookings: 0, gross: 0, tax: 0, discount: 0, commission: 0, technician: 0 }; r.bookings = Number(r.bookings) + 1; r.gross = Number(r.gross) + b.breakdown.total; r.tax = Number(r.tax) + b.breakdown.tax; r.discount = Number(r.discount) + b.breakdown.discount; r.commission = Number(r.commission) + (b.commission?.platform ?? 0); r.technician = Number(r.technician) + (b.commission?.technician ?? 0); groups.set(k, r); }
      const rows = [...groups.values()].sort((a, b) => String(a.period).localeCompare(String(b.period)));
      return { columns: [col('period', 'Period'), col('bookings', 'Completed', 'number'), col('gross', 'Gross revenue', 'money'), col('tax', 'Tax', 'money'), col('discount', 'Discounts', 'money'), col('commission', 'Platform commission', 'money'), col('technician', 'Technician earnings', 'money')], rows, totals: sumCol(rows, ['bookings', 'gross', 'tax', 'discount', 'commission', 'technician']), series: groupSeries(completed.map((b) => ({ at: b.scheduledEnd, value: b.breakdown.total, secondary: b.commission?.platform ?? 0 })), groupBy, fromD, toD) };
    }
    case 'commissions': {
      const rows: Row[] = db.categories.map((c) => { const list = completed.filter((b) => categoryOf(b) === c.name); const gross = list.reduce((s, b) => s + b.breakdown.total, 0); const commission = list.reduce((s, b) => s + (b.commission?.platform ?? 0), 0); return { category: c.name, bookings: list.length, gross, commission, rate: gross ? Math.round((commission / gross) * 1000) / 10 : 0 }; }).filter((r) => Number(r.bookings) > 0);
      return { columns: [col('category', 'Category'), col('bookings', 'Completed', 'number'), col('gross', 'Gross', 'money'), col('commission', 'Commission', 'money'), col('rate', 'Effective rate', 'percent')], rows, totals: sumCol(rows, ['bookings', 'gross', 'commission']), series: groupSeries(completed.map((b) => ({ at: b.scheduledEnd, value: b.commission?.platform ?? 0 })), groupBy, fromD, toD) };
    }
    case 'payments': {
      const txns = db.transactions.filter((t) => inR(t.createdAt));
      const rows: Row[] = txns.map((t) => ({ reference: t.reference, date: t.createdAt, customer: t.customer.name, type: t.type, method: t.method, status: t.status, amount: t.type === 'REFUND' ? -t.amount : t.amount, linked: t.bookingId ? db.bookings.find((b) => b.id === t.bookingId)?.reference ?? '' : db.orders.find((o) => o.id === t.orderId)?.reference ?? '' }));
      return { columns: [col('reference', 'Gateway ref'), col('date', 'Date', 'date'), col('customer', 'Customer'), col('linked', 'Booking / order'), col('type', 'Type'), col('method', 'Method'), col('status', 'Status'), col('amount', 'Amount', 'money')], rows, totals: { ...sumCol(rows.filter((r) => r.status === 'SUCCESS'), ['amount']), count: rows.length }, series: groupSeries(txns.filter((t) => t.status === 'SUCCESS').map((t) => ({ at: t.createdAt, value: t.type === 'REFUND' ? -t.amount : t.amount })), groupBy, fromD, toD) };
    }
    case 'payouts': {
      const list = db.payouts.filter((p) => inR(p.requestedAt));
      const rows: Row[] = list.map((p) => ({ id: p.id, technician: p.technician.name, requestedAt: p.requestedAt, processedAt: p.processedAt ?? '', status: p.status, reference: p.reference ?? '', bank: p.bankMasked, amount: p.amount }));
      return { columns: [col('id', 'Payout'), col('technician', 'Technician'), col('requestedAt', 'Requested', 'date'), col('processedAt', 'Processed', 'date'), col('status', 'Status'), col('reference', 'UTR'), col('bank', 'Bank'), col('amount', 'Amount', 'money')], rows, totals: { ...sumCol(rows, ['amount']), paid: rows.filter((r) => r.status === 'PAID').reduce((s, r) => s + Number(r.amount), 0) }, series: groupSeries(list.filter((p) => p.status === 'PAID' && p.processedAt).map((p) => ({ at: p.processedAt as string, value: p.amount })), groupBy, fromD, toD) };
    }
    case 'customers': {
      const rows: Row[] = db.customers.map((c) => { const mine = bookings.filter((b) => b.customer.id === c.id); return { name: c.name, phone: c.phone, joined: c.createdAt, status: c.status, bookings: mine.length, completed: mine.filter((b) => b.status === 'COMPLETED').length, spent: mine.filter((b) => b.status === 'COMPLETED').reduce((s, b) => s + b.breakdown.total, 0), orders: db.orders.filter((o) => o.customer.id === c.id && inR(o.createdAt)).length }; }).filter((r) => Number(r.bookings) + Number(r.orders) > 0).sort((a, b) => Number(b.spent) - Number(a.spent));
      return { columns: [col('name', 'Customer'), col('phone', 'Phone'), col('joined', 'Joined', 'date'), col('status', 'Status'), col('bookings', 'Bookings', 'number'), col('completed', 'Completed', 'number'), col('orders', 'Orders', 'number'), col('spent', 'Spent', 'money')], rows, totals: sumCol(rows, ['bookings', 'completed', 'orders', 'spent']), series: groupSeries(db.customers.filter((c) => inR(c.createdAt)).map((c) => ({ at: c.createdAt, value: 1 })), groupBy, fromD, toD) };
    }
    case 'technicians': {
      const rows: Row[] = db.technicians.filter((t) => t.kycStatus === 'APPROVED' || t.kycStatus === 'SUSPENDED').map((t) => { const mine = bookings.filter((b) => b.technician?.id === t.id); const done = mine.filter((b) => b.status === 'COMPLETED'); return { name: t.name, kycStatus: t.kycStatus, rating: t.rating, jobs: mine.length, completed: done.length, cancelled: mine.filter((b) => ['CANCELLED', 'REFUNDED'].includes(b.status)).length, earnings: done.reduce((s, b) => s + (b.commission?.technician ?? 0), 0), commission: done.reduce((s, b) => s + (b.commission?.platform ?? 0), 0) }; }).sort((a, b) => Number(b.earnings) - Number(a.earnings));
      return { columns: [col('name', 'Technician'), col('kycStatus', 'Status'), col('rating', 'Rating', 'number'), col('jobs', 'Jobs', 'number'), col('completed', 'Completed', 'number'), col('cancelled', 'Cancelled', 'number'), col('earnings', 'Earnings', 'money'), col('commission', 'Commission', 'money')], rows, totals: sumCol(rows, ['jobs', 'completed', 'cancelled', 'earnings', 'commission']), series: groupSeries(completed.map((b) => ({ at: b.scheduledEnd, value: b.commission?.technician ?? 0 })), groupBy, fromD, toD) };
    }
    case 'services': {
      const rows: Row[] = db.services.map((s) => { const mine = bookings.filter((b) => b.items.some((i) => i.serviceId === s.id)); const done = mine.filter((b) => b.status === 'COMPLETED'); return { name: s.name, category: s.categoryName, price: s.price, bookings: mine.length, completed: done.length, revenue: done.reduce((sum, b) => sum + b.items.filter((i) => i.serviceId === s.id).reduce((x, i) => x + i.unitPrice * i.quantity, 0), 0), rating: s.rating }; }).filter((r) => Number(r.bookings) > 0).sort((a, b) => Number(b.revenue) - Number(a.revenue));
      return { columns: [col('name', 'Service'), col('category', 'Category'), col('price', 'Price', 'money'), col('bookings', 'Bookings', 'number'), col('completed', 'Completed', 'number'), col('revenue', 'Revenue', 'money'), col('rating', 'Rating', 'number')], rows, totals: sumCol(rows, ['bookings', 'completed', 'revenue']), series: categoryPerformance(from, to).map((c) => ({ date: c.name, value: c.revenue, secondary: c.bookings })) };
    }
    case 'products': {
      const orders = db.orders.filter((o) => inR(o.createdAt) && !['CANCELLED', 'REFUNDED', 'RETURNED'].includes(o.status));
      const rows: Row[] = db.products.map((p) => { const lines = orders.flatMap((o) => o.items.filter((i) => i.productId === p.id)); const qty = lines.reduce((s, i) => s + i.quantity, 0); return { name: p.name, category: p.categoryName, price: p.price, orders: lines.length, units: qty, revenue: lines.reduce((s, i) => s + i.unitPrice * i.quantity, 0), stock: p.stock }; }).filter((r) => Number(r.units) > 0).sort((a, b) => Number(b.revenue) - Number(a.revenue));
      return { columns: [col('name', 'Product'), col('category', 'Category'), col('price', 'Price', 'money'), col('orders', 'Orders', 'number'), col('units', 'Units sold', 'number'), col('revenue', 'Revenue', 'money'), col('stock', 'Stock left', 'number')], rows, totals: sumCol(rows, ['orders', 'units', 'revenue']), series: groupSeries(orders.map((o) => ({ at: o.createdAt, value: o.total, secondary: 1 })), groupBy, fromD, toD) };
    }
    case 'inventory': {
      const rows: Row[] = db.products.map((p) => ({ name: p.name, category: p.categoryName, stock: p.stock, threshold: p.lowStockThreshold, status: p.stock === 0 ? 'OUT_OF_STOCK' : p.stock <= p.lowStockThreshold ? 'LOW' : 'OK', value: p.stock * p.price, active: p.active ? 'Yes' : 'No' })).sort((a, b) => Number(a.stock) - Number(b.stock));
      return { columns: [col('name', 'Product'), col('category', 'Category'), col('stock', 'Stock', 'number'), col('threshold', 'Low-stock threshold', 'number'), col('status', 'Status'), col('value', 'Stock value', 'money'), col('active', 'Active')], rows, totals: { ...sumCol(rows, ['stock', 'value']), low: rows.filter((r) => r.status !== 'OK').length } };
    }
    case 'cancellations': {
      const list = bookings.filter((b) => ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(b.status));
      const rows: Row[] = list.map((b) => ({ reference: b.reference, date: b.scheduledStart, customer: b.customer.name, service: serviceOf(b), technician: b.technician?.name ?? '', reason: b.cancellationReason ?? (b.status === 'CANCELLED' ? '' : 'Refund after completion'), cancelledBy: b.timeline.find((e) => e.status === 'CANCELLED')?.actor.type ?? 'SYSTEM', status: b.status, amount: b.breakdown.total, refunded: db.transactions.filter((t) => t.bookingId === b.id && t.type === 'REFUND').reduce((s, t) => s + t.amount, 0) }));
      return { columns: [col('reference', 'Reference'), col('date', 'Scheduled', 'date'), col('customer', 'Customer'), col('service', 'Service'), col('technician', 'Technician'), col('reason', 'Reason'), col('cancelledBy', 'Cancelled by'), col('status', 'Status'), col('amount', 'Amount', 'money'), col('refunded', 'Refunded', 'money')], rows, totals: { ...sumCol(rows, ['amount', 'refunded']), count: rows.length, rate: bookings.length ? Math.round((list.length / bookings.length) * 1000) / 10 : 0 }, series: groupSeries(list.map((b) => ({ at: b.scheduledStart, value: 1 })), groupBy, fromD, toD) };
    }
    default:
      return notFound(`Report type "${type}"`);
  }
}

export function technicianPerformance(from: string, to: string): TechnicianPerformance[] {
  return db.technicians.filter((t) => t.kycStatus === 'APPROVED' || t.kycStatus === 'SUSPENDED').map((t) => {
    const mine = db.bookings.filter((b) => b.technician?.id === t.id && inRange(b.scheduledStart, from, to));
    const done = mine.filter((b) => b.status === 'COMPLETED');
    const onTime = done.filter((b) => { const arrived = b.timeline.find((e) => e.status === 'ARRIVED'); return !arrived || new Date(arrived.at).getTime() <= new Date(b.scheduledStart).getTime() + 15 * 60_000; }).length;
    return { technicianId: t.id, name: t.name, jobs: done.length, rating: t.rating, earnings: done.reduce((s, b) => s + (b.commission?.technician ?? 0), 0), cancellations: mine.filter((b) => ['CANCELLED', 'REFUNDED'].includes(b.status)).length, onTimeRate: done.length ? Math.round((onTime / done.length) * 1000) / 10 : 100 };
  }).sort((a, b) => b.earnings - a.earnings);
}

export const adminReportHandlers = [
  route('get', '/admin/reports/technician-performance', (ctx) => { requireAdmin(ctx, 'reports:view'); return technicianPerformance(ctx.query('from') ?? dateKey(addDays(new Date(), -30)), ctx.query('to') ?? dateKey(new Date())); }),
  route('get', '/admin/reports/:type/export', (ctx) => {
    requireAdmin(ctx, 'reports:export');
    const format = ctx.query('format') ?? 'csv';
    if (!['csv', 'xlsx', 'pdf'].includes(format)) validation('format must be csv, xlsx or pdf', { format: ['Invalid'] });
    runReport(ctx.param('type'), ctx.query('from') ?? '', ctx.query('to') ?? '', 'day'); // 404 for unknown type
    return { url: `https://mock.fixit.in/exports/${ctx.param('type')}-${Date.now()}.${format}` };
  }),
  route('get', '/admin/reports/:type', (ctx) => {
    requireAdmin(ctx, 'reports:view');
    const groupBy = (ctx.query('groupBy') ?? 'day') as 'day' | 'week' | 'month';
    return runReport(ctx.param('type'), ctx.query('from') ?? dateKey(addDays(new Date(), -30)), ctx.query('to') ?? dateKey(new Date()), ['day', 'week', 'month'].includes(groupBy) ? groupBy : 'day');
  }),
];
