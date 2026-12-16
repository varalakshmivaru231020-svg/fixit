/** Admin: payments, payouts and technician ledgers, reports and file exports (CSV, XLSX, PDF). */
import { randomBytes } from 'node:crypto';
import { crc32, deflateRawSync, deflateSync } from 'node:zlib';
import type { AdminUser, SeriesPoint, TechnicianPerformance } from '@fixit/api-client';
import { audit, requireAdmin } from '../auth/guards';
import { approvePayout, assertPayoutCovered, findPayout, ledgerPage, markPayoutPaid, postLedger, rejectPayout } from '../domain/ledger';
import { notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef } from '../http/route';
import { addDays, dateKey, monthKey, nowIso, parseDate, rangeBounds, startOfDay, uid, weekKey } from '../http/util';
import type { AppStore, Where } from '../store/store';

/* ---------------- SQL helpers ---------------- */
type Bounds = { gte?: Date; lte?: Date };
type Raw = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
/** Day buckets follow the process timezone (pinned to the business timezone), the same one the JS date helpers use. */
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Collects positional parameters while a statement is being written. */
class Sql {
  params: unknown[] = [];
  p(v: unknown): string { this.params.push(v instanceof Date ? v.toISOString() : v); return `$${this.params.length}`; }
  range(col: string, b: Bounds): string {
    const parts: string[] = [];
    if (b.gte) parts.push(`${col} >= ${this.p(b.gte)}::timestamptz`);
    if (b.lte) parts.push(`${col} <= ${this.p(b.lte)}::timestamptz`);
    return parts.length ? parts.join(' AND ') : 'TRUE';
  }
  /** Local calendar day (YYYY-MM-DD) of a timestamptz expression. */
  day(expr: string): string { return `to_char((${expr}) AT TIME ZONE ${this.p(timeZone())}::text, 'YYYY-MM-DD')`; }
}

function query(store: AppStore, build: (q: Sql) => string): Promise<Raw[]> {
  const q = new Sql();
  const text = build(q);
  return store.sql<Raw>(text, q.params);
}

interface DayRow { day: string; value: number; secondary: number }
/** One aggregate row per local day. */
async function daily(store: AppStore, from: string, at: string, where: (q: Sql) => string, value: string, secondary = '0'): Promise<DayRow[]> {
  const rows = await query(store, (q) => `SELECT ${q.day(at)} AS day, ${value} AS value, ${secondary} AS secondary FROM ${from} WHERE ${where(q)} GROUP BY 1`);
  return rows.map((r) => ({ day: str(r.day), value: num(r.value), secondary: num(r.secondary) }));
}

/* ---------------- Reports ---------------- */
type GroupBy = 'day' | 'week' | 'month';
interface Column { key: string; label: string; type: 'text' | 'number' | 'money' | 'date' | 'percent' }
type Row = Record<string, string | number>;
interface Report { columns: Column[]; rows: Row[]; totals?: Record<string, number>; series?: SeriesPoint[] }

const GROUPS: GroupBy[] = ['day', 'week', 'month'];
const REPORT_TYPES = ['bookings', 'revenue', 'commissions', 'payments', 'payouts', 'customers', 'technicians', 'services', 'products', 'inventory', 'cancellations'];
const MAX_RANGE_DAYS = 3660;
const col = (key: string, label: string, type: Column['type'] = 'text'): Column => ({ key, label, type });
const sumCol = (rows: Row[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + Number(r[k] ?? 0), 0)]));
const rate1 = (part: number, whole: number) => Math.round((part / whole) * 1000) / 10;
const bucketOf = (g: GroupBy, d: Date) => (g === 'day' ? dateKey(d) : g === 'week' ? weekKey(d) : `${monthKey(d)}-01`);
const periodOf = (g: GroupBy, d: Date) => (g === 'day' ? dateKey(d) : g === 'week' ? `Week of ${weekKey(d)}` : monthKey(d));
const localDay = (day: string) => parseDate(day, new Date());

/** Rolls per-day aggregates up into day/week/month buckets covering [from, to]; empty buckets stay at zero. */
function groupSeries(days: DayRow[], groupBy: GroupBy, from: Date, to: Date): SeriesPoint[] {
  const map = new Map<string, SeriesPoint>();
  const cur = startOfDay(from);
  const end = startOfDay(to).getTime();
  while (cur.getTime() <= end) {
    const k = bucketOf(groupBy, cur);
    if (!map.has(k)) map.set(k, { date: localDay(k).toISOString(), value: 0, secondary: 0 });
    cur.setDate(cur.getDate() + 1);
  }
  for (const d of days) {
    const p = map.get(bucketOf(groupBy, localDay(d.day)));
    if (p) { p.value += d.value; p.secondary = (p.secondary ?? 0) + d.secondary; }
  }
  return [...map.values()];
}

const COMPLETED = `b.status = 'COMPLETED'`;
const PLATFORM = `COALESCE((b.doc->'commission'->>'platform')::numeric, 0)`;
const TECHNICIAN = `COALESCE((b.doc->'commission'->>'technician')::numeric, 0)`;
const SERVICE_NAMES = `COALESCE((SELECT string_agg(i.value->>'serviceName', ', ' ORDER BY i.ordinality) FROM jsonb_array_elements(b.doc->'items') WITH ORDINALITY i), '')`;
const PAYMENT_COLUMNS = [col('reference', 'Gateway ref'), col('date', 'Date', 'date'), col('customer', 'Customer'), col('linked', 'Booking / order'), col('type', 'Type'), col('method', 'Method'), col('status', 'Status'), col('amount', 'Amount', 'money')];

/** Transactions as report rows (refunds negative), newest first. */
async function paymentRows(store: AppStore, where: (q: Sql) => string): Promise<Row[]> {
  const rows = await query(store, (q) => `
    SELECT t.doc->>'reference' AS reference, t.doc->>'createdAt' AS date, t.doc->'customer'->>'name' AS customer, t.type, t.method, t.status, t.amount,
      CASE WHEN t.booking_id IS NOT NULL THEN COALESCE(b.reference, '') ELSE COALESCE(o.reference, '') END AS linked
    FROM transactions t LEFT JOIN bookings b ON b.id = t.booking_id LEFT JOIN orders o ON o.id = t.order_id
    WHERE ${where(q)} ORDER BY t.seq DESC`);
  return rows.map((r) => ({ reference: str(r.reference), date: str(r.date), customer: str(r.customer), type: str(r.type), method: str(r.method), status: str(r.status), amount: r.type === 'REFUND' ? -num(r.amount) : num(r.amount), linked: str(r.linked) }));
}

async function runReport(store: AppStore, type: string, from: string | undefined, to: string | undefined, groupBy: GroupBy): Promise<Report> {
  if (!REPORT_TYPES.includes(type)) notFound(`Report type "${type}"`);
  const fromD = parseDate(from, addDays(new Date(), -30));
  const toD = parseDate(to, new Date());
  if (toD.getTime() - fromD.getTime() > MAX_RANGE_DAYS * 86_400_000) validation('Choose a date range of 10 years or less', { from: ['Range too large'] });
  const bounds = rangeBounds(from, to);
  const scheduled = (q: Sql) => q.range('b.scheduled_start', bounds);
  const completed = (q: Sql) => `${COMPLETED} AND ${scheduled(q)}`;
  const series = (days: DayRow[]) => groupSeries(days, groupBy, fromD, toD);

  switch (type) {
    case 'bookings': {
      const data = await query(store, (q) => `
        SELECT b.reference, b.doc->>'scheduledStart' AS date, b.doc->'customer'->>'name' AS customer, ${SERVICE_NAMES} AS service, COALESCE(c.doc->>'name', '') AS category,
          COALESCE(b.doc->'technician'->>'name', '') AS technician, b.status, b.payment_status, b.total
        FROM bookings b LEFT JOIN services s ON s.id = b.doc->'items'->0->>'serviceId' LEFT JOIN service_categories c ON c.id = s.category_id
        WHERE ${scheduled(q)} ORDER BY b.seq DESC`);
      const rows: Row[] = data.map((r) => ({ reference: str(r.reference), date: str(r.date), customer: str(r.customer), service: str(r.service), category: str(r.category), technician: str(r.technician), status: str(r.status), paymentStatus: str(r.payment_status), amount: num(r.total) }));
      return {
        columns: [col('reference', 'Reference'), col('date', 'Scheduled', 'date'), col('customer', 'Customer'), col('service', 'Service'), col('category', 'Category'), col('technician', 'Technician'), col('status', 'Status'), col('paymentStatus', 'Payment'), col('amount', 'Amount', 'money')],
        rows, totals: { ...sumCol(rows, ['amount']), count: rows.length },
        series: series(await daily(store, 'bookings b', 'b.scheduled_start', scheduled, 'count(*)', `count(*) FILTER (WHERE ${COMPLETED})`)),
      };
    }
    case 'revenue': {
      const days = await query(store, (q) => `
        SELECT ${q.day('b.scheduled_end')} AS day, count(*) AS bookings, COALESCE(sum(b.total), 0) AS gross, COALESCE(sum((b.doc->'breakdown'->>'tax')::numeric), 0) AS tax,
          COALESCE(sum((b.doc->'breakdown'->>'discount')::numeric), 0) AS discount, sum(${PLATFORM}) AS commission, sum(${TECHNICIAN}) AS technician
        FROM bookings b WHERE ${completed(q)} GROUP BY 1`);
      const keys = ['bookings', 'gross', 'tax', 'discount', 'commission', 'technician'];
      const groups = new Map<string, Row>();
      for (const d of days) {
        const period = periodOf(groupBy, localDay(str(d.day)));
        const r = groups.get(period) ?? { period, bookings: 0, gross: 0, tax: 0, discount: 0, commission: 0, technician: 0 };
        for (const k of keys) r[k] = Number(r[k]) + num(d[k]);
        groups.set(period, r);
      }
      const rows = [...groups.values()].sort((a, b) => String(a.period).localeCompare(String(b.period)));
      return {
        columns: [col('period', 'Period'), col('bookings', 'Completed', 'number'), col('gross', 'Gross revenue', 'money'), col('tax', 'Tax', 'money'), col('discount', 'Discounts', 'money'), col('commission', 'Platform commission', 'money'), col('technician', 'Technician earnings', 'money')],
        rows, totals: sumCol(rows, keys), series: series(days.map((d) => ({ day: str(d.day), value: num(d.gross), secondary: num(d.commission) }))),
      };
    }
    case 'commissions': {
      // A booking belongs to the category of its first item, as in the bookings report.
      const data = await query(store, (q) => `
        SELECT s.category_id AS id, count(*) AS bookings, COALESCE(sum(b.total), 0) AS gross, sum(${PLATFORM}) AS commission
        FROM bookings b JOIN services s ON s.id = b.doc->'items'->0->>'serviceId' WHERE ${completed(q)} GROUP BY 1`);
      const byCategory = new Map(data.map((r) => [str(r.id), r]));
      const rows: Row[] = [];
      for (const c of await store.categories.all()) {
        const r = byCategory.get(c.id);
        if (!r || num(r.bookings) === 0) continue;
        const gross = num(r.gross);
        const commission = num(r.commission);
        rows.push({ category: c.name, bookings: num(r.bookings), gross, commission, rate: gross ? rate1(commission, gross) : 0 });
      }
      return {
        columns: [col('category', 'Category'), col('bookings', 'Completed', 'number'), col('gross', 'Gross', 'money'), col('commission', 'Commission', 'money'), col('rate', 'Effective rate', 'percent')],
        rows, totals: sumCol(rows, ['bookings', 'gross', 'commission']), series: series(await daily(store, 'bookings b', 'b.scheduled_end', completed, `sum(${PLATFORM})`)),
      };
    }
    case 'payments': {
      const created = (q: Sql) => q.range('t.created_at', bounds);
      const rows = await paymentRows(store, created);
      return {
        columns: PAYMENT_COLUMNS, rows, totals: { ...sumCol(rows.filter((r) => r.status === 'SUCCESS'), ['amount']), count: rows.length },
        series: series(await daily(store, 'transactions t', 't.created_at', (q) => `t.status = 'SUCCESS' AND ${created(q)}`, `sum(CASE WHEN t.type = 'REFUND' THEN -t.amount ELSE t.amount END)`)),
      };
    }
    case 'payouts': {
      const requested = (q: Sql) => q.range('p.requested_at', bounds);
      const data = await query(store, (q) => `
        SELECT p.id, p.doc->'technician'->>'name' AS technician, p.doc->>'requestedAt' AS requested_at, COALESCE(p.doc->>'processedAt', '') AS processed_at, p.status,
          COALESCE(p.doc->>'reference', '') AS reference, p.doc->>'bankMasked' AS bank, p.amount
        FROM payouts p WHERE ${requested(q)} ORDER BY p.seq DESC`);
      const rows: Row[] = data.map((r) => ({ id: str(r.id), technician: str(r.technician), requestedAt: str(r.requested_at), processedAt: str(r.processed_at), status: str(r.status), reference: str(r.reference), bank: str(r.bank), amount: num(r.amount) }));
      return {
        columns: [col('id', 'Payout'), col('technician', 'Technician'), col('requestedAt', 'Requested', 'date'), col('processedAt', 'Processed', 'date'), col('status', 'Status'), col('reference', 'UTR'), col('bank', 'Bank'), col('amount', 'Amount', 'money')],
        rows, totals: { ...sumCol(rows, ['amount']), paid: rows.filter((r) => r.status === 'PAID').reduce((s, r) => s + Number(r.amount), 0) },
        series: series(await daily(store, 'payouts p', `(p.doc->>'processedAt')::timestamptz`, (q) => `p.status = 'PAID' AND p.doc->>'processedAt' IS NOT NULL AND ${requested(q)}`, 'sum(p.amount)')),
      };
    }
    case 'customers': {
      const data = await query(store, (q) => `
        WITH bk AS (SELECT b.customer_id, count(*) AS n, count(*) FILTER (WHERE ${COMPLETED}) AS done, COALESCE(sum(b.total) FILTER (WHERE ${COMPLETED}), 0) AS spent FROM bookings b WHERE ${scheduled(q)} GROUP BY 1),
             od AS (SELECT o.customer_id, count(*) AS n FROM orders o WHERE ${q.range('o.created_at', bounds)} GROUP BY 1)
        SELECT c.doc->>'name' AS name, c.phone, c.doc->>'createdAt' AS joined, c.status, COALESCE(bk.n, 0) AS bookings, COALESCE(bk.done, 0) AS completed, COALESCE(bk.spent, 0) AS spent, COALESCE(od.n, 0) AS orders
        FROM customers c LEFT JOIN bk ON bk.customer_id = c.id LEFT JOIN od ON od.customer_id = c.id
        WHERE COALESCE(bk.n, 0) + COALESCE(od.n, 0) > 0 ORDER BY COALESCE(bk.spent, 0) DESC, c.seq DESC`);
      const rows: Row[] = data.map((r) => ({ name: str(r.name), phone: str(r.phone), joined: str(r.joined), status: str(r.status), bookings: num(r.bookings), completed: num(r.completed), spent: num(r.spent), orders: num(r.orders) }));
      return {
        columns: [col('name', 'Customer'), col('phone', 'Phone'), col('joined', 'Joined', 'date'), col('status', 'Status'), col('bookings', 'Bookings', 'number'), col('completed', 'Completed', 'number'), col('orders', 'Orders', 'number'), col('spent', 'Spent', 'money')],
        rows, totals: sumCol(rows, ['bookings', 'completed', 'orders', 'spent']), series: series(await daily(store, 'customers c', 'c.created_at', (q) => q.range('c.created_at', bounds), 'count(*)')),
      };
    }
    case 'technicians': {
      const data = await query(store, (q) => `
        WITH agg AS (
          SELECT b.technician_id AS tid, count(*) AS jobs, count(*) FILTER (WHERE ${COMPLETED}) AS completed, count(*) FILTER (WHERE b.status IN ('CANCELLED', 'REFUNDED')) AS cancelled,
            COALESCE(sum(${TECHNICIAN}) FILTER (WHERE ${COMPLETED}), 0) AS earnings, COALESCE(sum(${PLATFORM}) FILTER (WHERE ${COMPLETED}), 0) AS commission
          FROM bookings b WHERE b.technician_id IS NOT NULL AND ${scheduled(q)} GROUP BY 1)
        SELECT t.doc->>'name' AS name, t.kyc_status, (t.doc->>'rating')::float8 AS rating, COALESCE(agg.jobs, 0) AS jobs, COALESCE(agg.completed, 0) AS completed, COALESCE(agg.cancelled, 0) AS cancelled,
          COALESCE(agg.earnings, 0) AS earnings, COALESCE(agg.commission, 0) AS commission
        FROM technicians t LEFT JOIN agg ON agg.tid = t.id WHERE t.kyc_status IN ('APPROVED', 'SUSPENDED') ORDER BY COALESCE(agg.earnings, 0) DESC, t.seq DESC`);
      const rows: Row[] = data.map((r) => ({ name: str(r.name), kycStatus: str(r.kyc_status), rating: num(r.rating), jobs: num(r.jobs), completed: num(r.completed), cancelled: num(r.cancelled), earnings: num(r.earnings), commission: num(r.commission) }));
      return {
        columns: [col('name', 'Technician'), col('kycStatus', 'Status'), col('rating', 'Rating', 'number'), col('jobs', 'Jobs', 'number'), col('completed', 'Completed', 'number'), col('cancelled', 'Cancelled', 'number'), col('earnings', 'Earnings', 'money'), col('commission', 'Commission', 'money')],
        rows, totals: sumCol(rows, ['jobs', 'completed', 'cancelled', 'earnings', 'commission']), series: series(await daily(store, 'bookings b', 'b.scheduled_end', completed, `sum(${TECHNICIAN})`)),
      };
    }
    case 'services': {
      const data = await query(store, (q) => `
        WITH lines AS (
          SELECT b.id, b.status, i.value->>'serviceId' AS sid, (i.value->>'unitPrice')::numeric * (i.value->>'quantity')::numeric AS line
          FROM bookings b CROSS JOIN LATERAL jsonb_array_elements(b.doc->'items') i WHERE ${scheduled(q)}),
        agg AS (SELECT sid, count(DISTINCT id) AS bookings, count(DISTINCT id) FILTER (WHERE status = 'COMPLETED') AS completed, COALESCE(sum(line) FILTER (WHERE status = 'COMPLETED'), 0) AS revenue FROM lines GROUP BY 1)
        SELECT s.doc->>'name' AS name, s.doc->>'categoryName' AS category, s.price, agg.bookings, agg.completed, agg.revenue, (s.doc->>'rating')::float8 AS rating
        FROM services s JOIN agg ON agg.sid = s.id ORDER BY agg.revenue DESC, s.seq DESC`);
      const rows: Row[] = data.map((r) => ({ name: str(r.name), category: str(r.category), price: num(r.price), bookings: num(r.bookings), completed: num(r.completed), revenue: num(r.revenue), rating: num(r.rating) }));
      // The chart of this report is revenue and bookings per category (a booking counts for every category it has an item in).
      const categories = await query(store, (q) => `
        WITH hit AS (
          SELECT DISTINCT b.id, b.status, b.total, s.category_id AS cid
          FROM bookings b CROSS JOIN LATERAL jsonb_array_elements(b.doc->'items') i JOIN services s ON s.id = i.value->>'serviceId' WHERE ${scheduled(q)}),
        agg AS (SELECT cid, count(*) AS bookings, COALESCE(sum(total) FILTER (WHERE status = 'COMPLETED'), 0) AS revenue FROM hit GROUP BY 1)
        SELECT c.doc->>'name' AS name, COALESCE(agg.bookings, 0) AS bookings, COALESCE(agg.revenue, 0) AS revenue
        FROM service_categories c LEFT JOIN agg ON agg.cid = c.id ORDER BY COALESCE(agg.revenue, 0) DESC, c.seq DESC`);
      return {
        columns: [col('name', 'Service'), col('category', 'Category'), col('price', 'Price', 'money'), col('bookings', 'Bookings', 'number'), col('completed', 'Completed', 'number'), col('revenue', 'Revenue', 'money'), col('rating', 'Rating', 'number')],
        rows, totals: sumCol(rows, ['bookings', 'completed', 'revenue']), series: categories.map((c) => ({ date: str(c.name), value: num(c.revenue), secondary: num(c.bookings) })),
      };
    }
    case 'products': {
      const sold = (q: Sql) => `o.status NOT IN ('CANCELLED', 'REFUNDED', 'RETURNED') AND ${q.range('o.created_at', bounds)}`;
      const data = await query(store, (q) => `
        WITH lines AS (
          SELECT i.value->>'productId' AS pid, (i.value->>'quantity')::numeric AS qty, (i.value->>'unitPrice')::numeric * (i.value->>'quantity')::numeric AS line
          FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.doc->'items') i WHERE ${sold(q)}),
        agg AS (SELECT pid, count(*) AS orders, COALESCE(sum(qty), 0) AS units, COALESCE(sum(line), 0) AS revenue FROM lines GROUP BY 1)
        SELECT p.doc->>'name' AS name, p.doc->>'categoryName' AS category, p.price, agg.orders, agg.units, agg.revenue, p.stock
        FROM products p JOIN agg ON agg.pid = p.id WHERE agg.units > 0 ORDER BY agg.revenue DESC, p.seq DESC`);
      const rows: Row[] = data.map((r) => ({ name: str(r.name), category: str(r.category), price: num(r.price), orders: num(r.orders), units: num(r.units), revenue: num(r.revenue), stock: num(r.stock) }));
      return {
        columns: [col('name', 'Product'), col('category', 'Category'), col('price', 'Price', 'money'), col('orders', 'Orders', 'number'), col('units', 'Units sold', 'number'), col('revenue', 'Revenue', 'money'), col('stock', 'Stock left', 'number')],
        rows, totals: sumCol(rows, ['orders', 'units', 'revenue']), series: series(await daily(store, 'orders o', 'o.created_at', sold, 'sum(o.total)', 'count(*)')),
      };
    }
    case 'inventory': {
      // A snapshot of the (small) product catalogue; the date range does not apply.
      const rows: Row[] = (await store.products.all())
        .map((p) => ({ name: p.name, category: p.categoryName, stock: p.stock, threshold: p.lowStockThreshold, status: p.stock === 0 ? 'OUT_OF_STOCK' : p.stock <= p.lowStockThreshold ? 'LOW' : 'OK', value: p.stock * p.price, active: p.active ? 'Yes' : 'No' }))
        .sort((a, b) => a.stock - b.stock);
      return {
        columns: [col('name', 'Product'), col('category', 'Category'), col('stock', 'Stock', 'number'), col('threshold', 'Low-stock threshold', 'number'), col('status', 'Status'), col('value', 'Stock value', 'money'), col('active', 'Active')],
        rows, totals: { ...sumCol(rows, ['stock', 'value']), low: rows.filter((r) => r.status !== 'OK').length },
      };
    }
    default: {
      const cancelled = (q: Sql) => `b.status IN ('CANCELLED', 'REFUNDED', 'REFUND_PENDING') AND ${scheduled(q)}`;
      const data = await query(store, (q) => `
        SELECT b.reference, b.doc->>'scheduledStart' AS date, b.doc->'customer'->>'name' AS customer, ${SERVICE_NAMES} AS service, COALESCE(b.doc->'technician'->>'name', '') AS technician,
          COALESCE(b.doc->>'cancellationReason', CASE WHEN b.status = 'CANCELLED' THEN '' ELSE 'Refund after completion' END) AS reason,
          COALESCE((SELECT e.value->'actor'->>'type' FROM jsonb_array_elements(b.doc->'timeline') WITH ORDINALITY e WHERE e.value->>'status' = 'CANCELLED' ORDER BY e.ordinality LIMIT 1), 'SYSTEM') AS cancelled_by,
          b.status, b.total, (SELECT COALESCE(sum(t.amount), 0) FROM transactions t WHERE t.booking_id = b.id AND t.type = 'REFUND') AS refunded
        FROM bookings b WHERE ${cancelled(q)} ORDER BY b.seq DESC`);
      const rows: Row[] = data.map((r) => ({ reference: str(r.reference), date: str(r.date), customer: str(r.customer), service: str(r.service), technician: str(r.technician), reason: str(r.reason), cancelledBy: str(r.cancelled_by), status: str(r.status), amount: num(r.total), refunded: num(r.refunded) }));
      const all = await store.bookings.count({ scheduledStart: bounds });
      return {
        columns: [col('reference', 'Reference'), col('date', 'Scheduled', 'date'), col('customer', 'Customer'), col('service', 'Service'), col('technician', 'Technician'), col('reason', 'Reason'), col('cancelledBy', 'Cancelled by'), col('status', 'Status'), col('amount', 'Amount', 'money'), col('refunded', 'Refunded', 'money')],
        rows, totals: { ...sumCol(rows, ['amount', 'refunded']), count: rows.length, rate: all ? rate1(rows.length, all) : 0 },
        series: series(await daily(store, 'bookings b', 'b.scheduled_start', cancelled, 'count(*)')),
      };
    }
  }
}

async function technicianPerformance(store: AppStore, from: string, to: string): Promise<TechnicianPerformance[]> {
  const bounds = rangeBounds(from, to);
  // On time: no ARRIVED event recorded, or the first one is within 15 minutes of the scheduled start.
  const data = await query(store, (q) => `
    WITH jobs AS (
      SELECT b.technician_id AS tid, b.status, b.scheduled_start, ${TECHNICIAN} AS earned,
        (SELECT (e.value->>'at')::timestamptz FROM jsonb_array_elements(b.doc->'timeline') WITH ORDINALITY e WHERE e.value->>'status' = 'ARRIVED' ORDER BY e.ordinality LIMIT 1) AS arrived
      FROM bookings b WHERE b.technician_id IS NOT NULL AND ${q.range('b.scheduled_start', bounds)}),
    agg AS (
      SELECT tid, count(*) FILTER (WHERE status = 'COMPLETED') AS done, COALESCE(sum(earned) FILTER (WHERE status = 'COMPLETED'), 0) AS earnings,
        count(*) FILTER (WHERE status IN ('CANCELLED', 'REFUNDED')) AS cancellations,
        count(*) FILTER (WHERE status = 'COMPLETED' AND (arrived IS NULL OR arrived <= scheduled_start + interval '15 minutes')) AS on_time
      FROM jobs GROUP BY 1)
    SELECT t.id, t.doc->>'name' AS name, (t.doc->>'rating')::float8 AS rating, COALESCE(agg.done, 0) AS done, COALESCE(agg.earnings, 0) AS earnings, COALESCE(agg.cancellations, 0) AS cancellations, COALESCE(agg.on_time, 0) AS on_time
    FROM technicians t LEFT JOIN agg ON agg.tid = t.id WHERE t.kyc_status IN ('APPROVED', 'SUSPENDED') ORDER BY COALESCE(agg.earnings, 0) DESC, t.seq DESC`);
  return data.map((r) => {
    const done = num(r.done);
    return { technicianId: str(r.id), name: str(r.name), jobs: done, rating: num(r.rating), earnings: num(r.earnings), cancellations: num(r.cancellations), onTimeRate: done ? rate1(num(r.on_time), done) : 100 };
  });
}

/* ---------------- Export files ---------------- */
type ExportFormat = 'csv' | 'xlsx' | 'pdf';
/** A cell with `value` is a number this server produced; anything else is text that may have come from users. */
interface Cell { text: string; value?: number }
interface Sheet { headers: string[]; rows: Cell[][] }
const EXPORT_URL_TTL_SECONDS = 900;
const EXPORT_CONTENT_TYPES: Record<ExportFormat, string> = { csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' };

function toCell(c: Column, v: string | number | undefined): Cell {
  if (v === undefined || v === '') return { text: '' };
  if (c.type === 'money') { const rupees = Math.round(Number(v)) / 100; return { text: rupees.toFixed(2), value: rupees }; }
  if (c.type === 'number' || c.type === 'percent') { const n = Number(v); return Number.isFinite(n) ? { text: String(n), value: n } : { text: String(v) }; }
  if (c.type === 'date') {
    const d = new Date(String(v));
    return { text: Number.isNaN(d.getTime()) ? String(v) : `${dateKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
  }
  return { text: String(v) };
}

/** Report as a flat sheet: amounts in rupees, dates in local time, and a totals row where the report has totals. */
function toSheet(report: Pick<Report, 'columns' | 'rows' | 'totals'>): Sheet {
  const headers = report.columns.map((c) => (c.type === 'money' ? `${c.label} (INR)` : c.type === 'percent' ? `${c.label} (%)` : c.label));
  const rows = report.rows.map((r) => report.columns.map((c) => toCell(c, r[c.key])));
  const totals = report.totals ?? {};
  if (report.rows.length && report.columns.some((c, i) => i > 0 && totals[c.key] !== undefined)) {
    rows.push(report.columns.map((c, i) => (i === 0 ? { text: 'Total' } : c.type !== 'text' && c.type !== 'date' && totals[c.key] !== undefined ? toCell(c, totals[c.key]) : { text: '' })));
  }
  return { headers, rows };
}

/** Quotes a CSV field and neutralises spreadsheet formulas: text starting with = + - @ (or tab/CR) gets a leading quote. */
export function csvField(text: string, guard = true): string {
  const s = guard && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(sheet: Sheet): Buffer {
  const lines = [sheet.headers.map((h) => csvField(h)).join(','), ...sheet.rows.map((r) => r.map((c) => csvField(c.text, c.value === undefined)).join(','))];
  // The BOM makes Excel read the file as UTF-8.
  return Buffer.from(`﻿${lines.join('\r\n')}\r\n`, 'utf8');
}

/** Minimal ZIP archive (deflate), enough for an .xlsx container. */
function zip(files: { name: string; data: Buffer }[]): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const packed = deflateRawSync(f.data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12);
    head.writeUInt32LE(crc32(f.data), 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(f.data.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(8, 10); entry.writeUInt16LE(0, 12); entry.writeUInt16LE(0x21, 14);
    entry.writeUInt32LE(crc32(f.data), 16); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(f.data.length, 24); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(offset, 42);
    local.push(head, name, packed);
    central.push(entry, name);
    offset += head.length + name.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const xmlText = (s: string) => s.replace(/[^\x09\x0A\x0D\x20-퟿-�]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One-sheet workbook. Text is written as inline strings, which spreadsheets never evaluate as formulas. */
function toXlsx(sheet: Sheet, sheetName: string): Buffer {
  const cell = (c: Cell) => (c.value !== undefined ? `<c><v>${c.value}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${xmlText(c.text)}</t></is></c>`);
  const row = (cells: Cell[]) => `<row>${cells.map(cell).join('')}</row>`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'http://schemas.openxmlformats.org';
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${xmlText(sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `${head}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${row(sheet.headers.map((h) => ({ text: h })))}${sheet.rows.map(row).join('')}</sheetData></worksheet>`,
  };
  return zip(Object.entries(files).map(([name, xml]) => ({ name, data: Buffer.from(xml, 'utf8') })));
}

export interface PdfText { x: number; y: number; size: number; text: string; bold?: boolean }

/** Minimal PDF writer: pages of positioned text in Helvetica. Characters outside Latin-1 are replaced with "?". */
export function pdfDocument(pages: PdfText[][], width: number, height: number): Buffer {
  const escape = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?').replace(/[\\()]/g, '\\$&');
  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => { objects.push(typeof body === 'string' ? Buffer.from(body, 'latin1') : body); return objects.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // page tree, filled in below
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const page of pages.length ? pages : [[]]) {
    const ops = page.map((t) => `BT /${t.bold ? 'F2' : 'F1'} ${t.size} Tf ${t.x.toFixed(1)} ${t.y.toFixed(1)} Td (${escape(t.text)}) Tj ET`).join('\n');
    const packed = deflateSync(Buffer.from(ops, 'latin1'));
    const content = add(Buffer.concat([Buffer.from(`<< /Length ${packed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), packed, Buffer.from('\nendstream', 'latin1')]));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`, 'latin1');
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const offsets: number[] = [];
  let length = chunks[0]!.length;
  objects.forEach((body, i) => {
    offsets.push(length);
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
    chunks.push(chunk);
    length += chunk.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(chunks);
}

/** Landscape A4 table; long text is cut to the column width. */
function toPdf(sheet: Sheet, title: string, subtitle: string): Buffer {
  const W = 842; const H = 595; const M = 30; const SIZE = 7; const LINE = 11;
  const colWidth = (W - 2 * M) / Math.max(1, sheet.headers.length);
  // Rough Helvetica advance widths (in em) are enough to keep a cell inside its column.
  const em = (ch: string) => (/[A-Z_@%&mw]/.test(ch) ? 0.72 : /[iljtfr.,:;'|!() ]/.test(ch) ? 0.32 : 0.56);
  const fit = (s: string) => {
    let width = 0;
    for (let i = 0; i < s.length; i++) {
      width += em(s[i]!) * SIZE;
      if (width > colWidth - 6) return `${s.slice(0, Math.max(1, i - 1))}..`;
    }
    return s;
  };
  const perPage = Math.floor((H - 2 * M - 44) / LINE);
  const pageCount = Math.max(1, Math.ceil(sheet.rows.length / perPage));
  const pages: PdfText[][] = [];
  for (let p = 0; p < pageCount; p++) {
    const page: PdfText[] = [
      { x: M, y: H - M - 6, size: 13, text: title, bold: true },
      { x: M, y: H - M - 20, size: 8, text: `${subtitle}   Page ${p + 1} of ${pageCount}` },
    ];
    let y = H - M - 40;
    sheet.headers.forEach((h, i) => page.push({ x: M + i * colWidth, y, size: SIZE, text: fit(h), bold: true }));
    for (const r of sheet.rows.slice(p * perPage, (p + 1) * perPage)) {
      y -= LINE;
      const bold = r[0]?.text === 'Total';
      r.forEach((c, i) => { if (c.text) page.push({ x: M + i * colWidth, y, size: SIZE, text: fit(c.text), bold }); });
    }
    pages.push(page);
  }
  return pdfDocument(pages, W, H);
}

/** Stores a generated file privately and returns a short-lived signed link to it. */
export async function publishFile(ctx: Ctx, admin: AdminUser, folder: string, name: string, extension: string, data: Buffer, contentType: string, purpose: string): Promise<{ url: string }> {
  const key = `${folder}/${name}-${randomBytes(16).toString('hex')}.${extension}`;
  await ctx.services.storage.put(key, data, contentType);
  ctx.store.files.add({ id: uid('file'), key, fileName: `${name}.${extension}`, contentType, size: data.length, purpose, ownerId: admin.id, createdAt: nowIso() });
  return { url: ctx.services.storage.signedUrl(key, EXPORT_URL_TTL_SECONDS) };
}

function exportFile(ctx: Ctx, admin: AdminUser, name: string, title: string, format: ExportFormat, report: Pick<Report, 'columns' | 'rows' | 'totals'>): Promise<{ url: string }> {
  const sheet = toSheet(report);
  const from = ctx.query('from');
  const to = ctx.query('to');
  const subtitle = `${from || to ? `${from ?? 'start'} to ${to ?? 'today'}` : 'All dates'}   Generated ${dateKey(new Date())} by ${admin.name}`;
  const data = format === 'csv' ? toCsv(sheet) : format === 'xlsx' ? toXlsx(sheet, title) : toPdf(sheet, title, subtitle);
  return publishFile(ctx, admin, 'exports', name, format, data, EXPORT_CONTENT_TYPES[format], 'export');
}

const titleOf = (type: string) => `${type.charAt(0).toUpperCase()}${type.slice(1)} report`;

export const adminFinanceRoutes: RouteDef[] = [
  /* ---------------- Payments ---------------- */
  route('get', '/admin/payments/export', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payments:export');
    // The same filters as the list, so the file holds what the screen shows.
    const from = ctx.query('from');
    const to = ctx.query('to');
    const search = ctx.listQuery().q;
    const rows = await paymentRows(ctx.store, (q) => {
      const parts = [q.range('t.created_at', rangeBounds(from, to))];
      for (const [column, value] of [['t.status', ctx.query('status')], ['t.method', ctx.query('method')], ['t.type', ctx.query('type')]] as const) if (value) parts.push(`${column} = ${q.p(value)}`);
      if (search) parts.push(`t.search LIKE ${q.p(`%${search.toLowerCase()}%`)}`);
      return parts.join(' AND ');
    });
    return exportFile(ctx, admin, 'payments', 'Payments', 'csv', { columns: PAYMENT_COLUMNS, rows });
  }),

  route('post', '/admin/payments/reconcile', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payments:edit');
    const { from, to } = await ctx.body<{ from?: string; to?: string }>();
    if (typeof from !== 'string' || typeof to !== 'string' || !from || !to) validation('from and to are required', { from: ['Required'], to: ['Required'] });
    // No gateway settlement feed is connected yet, so this checks the recorded gateway payments in the range
    // against the bookings and orders they belong to and reports the ones that do not add up.
    const checked = (q: Sql) => `
      WITH checked AS (
        SELECT t.id, t.seq, CASE
          WHEN t.status = 'PENDING' AND t.created_at < now() - interval '30 minutes' THEN 'Still pending after 30 minutes; check the outcome with the payment gateway'
          WHEN t.status = 'SUCCESS' AND b.id IS NULL AND o.id IS NULL THEN 'Captured payment is not linked to an existing booking or order'
          WHEN t.status = 'SUCCESS' AND EXISTS (
            SELECT 1 FROM transactions d WHERE d.type = 'PAYMENT' AND d.status = 'SUCCESS' AND d.seq < t.seq
              AND ((t.booking_id IS NOT NULL AND d.booking_id = t.booking_id) OR (t.order_id IS NOT NULL AND d.order_id = t.order_id))
          ) THEN 'More than one captured payment for ' || COALESCE(b.reference, o.reference)
          WHEN t.status = 'SUCCESS' AND COALESCE(b.payment_status, o.payment_status) NOT IN ('PAID', 'REFUND_PENDING', 'REFUNDED')
            THEN 'Payment captured, but ' || COALESCE(b.reference, o.reference) || ' is marked ' || COALESCE(b.payment_status, o.payment_status)
        END AS reason
        FROM transactions t LEFT JOIN bookings b ON b.id = t.booking_id LEFT JOIN orders o ON o.id = t.order_id
        WHERE t.type = 'PAYMENT' AND t.method <> 'PAY_AFTER_SERVICE' AND ${q.range('t.created_at', rangeBounds(from, to))})`;
    const [counts] = await query(ctx.store, (q) => `${checked(q)} SELECT count(*) AS total, count(reason) AS mismatched FROM checked`);
    const worst = await query(ctx.store, (q) => `${checked(q)} SELECT id, reason FROM checked WHERE reason IS NOT NULL ORDER BY seq DESC LIMIT 200`);
    const total = num(counts?.total);
    const bad = num(counts?.mismatched);
    audit(ctx, admin, 'payments.reconcile', 'Transaction', '*', `Reconciled ${total} transactions (${bad} mismatched)`);
    return { matched: total - bad, mismatched: worst.map((r) => ({ transactionId: str(r.id), reason: str(r.reason) })) };
  }),

  route('get', '/admin/payments', async (ctx) => {
    await requireAdmin(ctx, 'payments:view');
    const from = ctx.query('from');
    const to = ctx.query('to');
    const where: Where = { status: ctx.query('status'), method: ctx.query('method'), type: ctx.query('type'), createdAt: from || to ? rangeBounds(from, to) : undefined };
    return ctx.store.transactions.list(ctx.listQuery(), where);
  }),

  route('get', '/admin/payments/:id', async (ctx) => {
    await requireAdmin(ctx, 'payments:view');
    const id = ctx.param('id');
    const t = (await ctx.store.transactions.get(id)) ?? (await ctx.store.transactions.findOne({ reference: id }));
    if (!t) notFound('Transaction');
    // Gateway webhook deliveries are not recorded yet, so there are none to show (the mock invented two per payment).
    return { ...t, webhookEvents: [] as { id: string; event: string; at: string; verified: boolean }[] };
  }),

  /* ---------------- Payouts ---------------- */
  route('get', '/admin/payouts/summary', async (ctx) => {
    await requireAdmin(ctx, 'payouts:view');
    const now = new Date();
    const [p] = await query(ctx.store, (q) => `
      SELECT COALESCE(sum(amount) FILTER (WHERE status = 'PENDING'), 0) AS pending_amount, count(*) FILTER (WHERE status = 'PENDING') AS pending_count,
        COALESCE(sum(amount) FILTER (WHERE status = 'PAID' AND (doc->>'processedAt')::timestamptz >= ${q.p(new Date(now.getFullYear(), now.getMonth(), 1))}::timestamptz
          AND (doc->>'processedAt')::timestamptz < ${q.p(new Date(now.getFullYear(), now.getMonth() + 1, 1))}::timestamptz), 0) AS paid
      FROM payouts`);
    const [l] = await query(ctx.store, () => `
      SELECT COALESCE(sum(amount) FILTER (WHERE type IN ('CREDIT', 'INCENTIVE')), 0) AS earnings,
        COALESCE(sum(amount) FILTER (WHERE type = 'COMMISSION' OR (type = 'ADJUSTMENT' AND amount < 0)), 0) AS deductions
      FROM ledger_entries`);
    return { pendingAmount: num(p?.pending_amount), pendingCount: num(p?.pending_count), paidThisMonth: num(p?.paid), totalEarnings: num(l?.earnings), totalDeductions: Math.abs(num(l?.deductions)) };
  }),

  route('get', '/admin/payouts/ledger/:technicianId', async (ctx) => {
    await requireAdmin(ctx, 'payouts:view');
    const t = await ctx.store.technicians.get(ctx.param('technicianId'));
    if (!t) notFound('Technician');
    return ledgerPage(ctx.store, t.id, ctx.listQuery());
  }),

  route('post', '/admin/payouts/ledger/:technicianId/adjustments', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payouts:edit');
    const t = await ctx.store.technicians.get(ctx.param('technicianId'));
    if (!t) notFound('Technician');
    const { amount, reason } = await ctx.body<{ amount?: number; reason?: string }>();
    if (typeof amount !== 'number' || !Number.isFinite(amount) || Math.round(amount) === 0) validation('Enter a non-zero amount (negative to deduct)', { amount: ['Invalid'] });
    if (typeof reason !== 'string' || !reason.trim()) validation('A reason is required', { reason: ['Required'] });
    const entry = await postLedger(ctx.store, t.id, { type: 'ADJUSTMENT', description: `Adjustment: ${reason.trim()}`, amount });
    audit(ctx, admin, 'ledger.adjust', 'Technician', t.id, `Adjusted ${t.name} by ₹${(entry.amount / 100).toFixed(0)}: ${reason.trim()}`);
    ctx.status(201);
    return entry;
  }),

  route('get', '/admin/payouts', async (ctx) => {
    await requireAdmin(ctx, 'payouts:view');
    return ctx.store.payouts.list(ctx.listQuery(), { status: ctx.query('status'), technicianId: ctx.query('technicianId') });
  }),

  route('post', '/admin/payouts/:id/approve', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payouts:approve');
    const p = approvePayout(ctx.store, await findPayout(ctx.store, ctx.param('id')));
    audit(ctx, admin, 'payout.approve', 'Payout', p.id, `Approved payout of ₹${(p.amount / 100).toFixed(0)} to ${p.technician.name}`);
    return p;
  }),

  route('post', '/admin/payouts/:id/reject', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payouts:approve');
    const { reason } = await ctx.body<{ reason?: string }>();
    const p = rejectPayout(ctx.store, await findPayout(ctx.store, ctx.param('id')), typeof reason === 'string' ? reason.trim() : '');
    audit(ctx, admin, 'payout.reject', 'Payout', p.id, `Rejected payout to ${p.technician.name}: ${p.reason}`);
    return p;
  }),

  route('post', '/admin/payouts/:id/paid', async (ctx) => {
    const admin = await requireAdmin(ctx, 'payouts:edit');
    const { reference, paidAt } = await ctx.body<{ reference?: string; paidAt?: string }>();
    const payout = await findPayout(ctx.store, ctx.param('id'));
    // The balance can have dropped since the request was made (adjustments); never pay out more than is there.
    await assertPayoutCovered(ctx.store, payout);
    const p = await markPayoutPaid(ctx.store, payout, typeof reference === 'string' ? reference.trim() : '', typeof paidAt === 'string' ? paidAt : '');
    audit(ctx, admin, 'payout.paid', 'Payout', p.id, `Marked payout to ${p.technician.name} as paid (${p.reference})`);
    return p;
  }),

  route('get', '/admin/payouts/:id', async (ctx) => {
    await requireAdmin(ctx, 'payouts:view');
    const p = await findPayout(ctx.store, ctx.param('id'));
    // The technician's ledger, newest first; capped so a long history cannot bloat the payout screen.
    return { ...p, ledger: await ctx.store.ledger.find({ owner: p.technician.id }, { sort: 'at:desc', limit: 500 }) };
  }),

  /* ---------------- Reports ---------------- */
  route('get', '/admin/reports/technician-performance', async (ctx) => {
    await requireAdmin(ctx, 'reports:view');
    return technicianPerformance(ctx.store, ctx.query('from') ?? dateKey(addDays(new Date(), -30)), ctx.query('to') ?? dateKey(new Date()));
  }),

  route('get', '/admin/reports/:type/export', async (ctx) => {
    const admin = await requireAdmin(ctx, 'reports:export');
    const format = (ctx.query('format') ?? 'csv') as ExportFormat;
    if (!['csv', 'xlsx', 'pdf'].includes(format)) validation('format must be csv, xlsx or pdf', { format: ['Invalid'] });
    const type = ctx.param('type');
    const groupBy = ctx.query('groupBy') as GroupBy;
    // Without a date range the export covers everything (the screen always sends one).
    const report = await runReport(ctx.store, type, ctx.query('from'), ctx.query('to'), GROUPS.includes(groupBy) ? groupBy : 'day');
    return exportFile(ctx, admin, type, titleOf(type), format, report);
  }),

  route('get', '/admin/reports/:type', async (ctx) => {
    await requireAdmin(ctx, 'reports:view');
    const groupBy = ctx.query('groupBy') as GroupBy;
    return runReport(ctx.store, ctx.param('type'), ctx.query('from') ?? dateKey(addDays(new Date(), -30)), ctx.query('to') ?? dateKey(new Date()), GROUPS.includes(groupBy) ? groupBy : 'day');
  }),
];
