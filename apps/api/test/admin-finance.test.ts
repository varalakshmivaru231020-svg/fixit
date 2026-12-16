import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Api, Booking, LedgerEntry, Payout, Product, Transaction } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requestPayout } from '../src/domain/ledger';
import { addDays, dateKey, inRange, monthKey, uid, weekKey } from '../src/http/util';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
let admin: Api;
let finance: Api; // FINANCE_MANAGER: payments view/edit/export, payouts view/edit/approve/export, reports view/export
let ops: Api; // OPERATIONS_MANAGER: payments:view, payouts:view, reports view/export; no edit or approve
let techManager: Api; // TECHNICIAN_MANAGER: payouts:view, reports:view; no payments, no reports:export
let support: Api; // CUSTOMER_SUPPORT: none of payments, payouts, reports
let bookingManager: Api; // BOOKING_MANAGER: none of payments, payouts, reports
let financeToken: string;
const stored: string[] = [];

beforeAll(async () => {
  s = await startTestServer();
  admin = await s.admin();
  finance = await s.admin('finance_manager');
  ops = await s.admin('operations_manager');
  techManager = await s.admin('technician_manager');
  support = await s.admin('customer_support');
  bookingManager = await s.admin('booking_manager');
  financeToken = (await s.anon.auth.adminLogin('finance_manager@fixit.in', SEED.adminPassword, '123456')).session.accessToken;
});
afterAll(async () => {
  for (const key of stored) await rm(path.resolve(s.built.cfg.uploadDir, key), { force: true });
  await s.close();
});

const sql = async <R,>(text: string, params: unknown[] = []) => (await s.built.db.query<R>(text, params)).rows;
const count = async (text: string, params: unknown[] = []) => Number((await sql<{ n: number }>(`SELECT count(*)::int AS n FROM ${text}`, params))[0]!.n);
const withStore = <T,>(fn: (store: AppStore) => Promise<T>) => s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
const audited = async (entityType: string, action: string, entityId?: string) => {
  const logs = await admin.admin.roles.auditLogs({ entityType, pageSize: 200 });
  return logs.items.some((l) => l.action === action && (entityId === undefined || l.entityId === entityId));
};
const balanceOf = async (technicianId: string) => Number((await sql<{ total: string }>('SELECT COALESCE(sum(amount), 0) AS total FROM ledger_entries WHERE owner_id = $1', [technicianId]))[0]!.total);
const payoutEntries = (technicianId: string, reference: string) => count(`ledger_entries WHERE owner_id = $1 AND type = 'PAYOUT' AND doc->>'description' = $2`, [technicianId, `Payout ${reference}`]);

/** Downloads a file behind a signed URL. The test config's public URL has no port, so the same path is fetched on the listening server. */
async function download(url: string) {
  const parsed = new URL(url);
  const key = decodeURIComponent(parsed.pathname.split('/files/')[1]!);
  stored.push(key);
  const res = await fetch(`${s.baseUrl}/files/${key}${parsed.search}`);
  return { key, parsed, res, bytes: Buffer.from(await res.arrayBuffer()) };
}

/** Technicians that can request a payout: approved, with a bank account and nothing in flight. */
async function freeTechnicians(n: number): Promise<string[]> {
  const rows = await sql<{ id: string }>(`
    SELECT t.id FROM technicians t WHERE t.kyc_status = 'APPROVED' AND jsonb_typeof(t.doc->'bank') = 'object'
      AND NOT EXISTS (SELECT 1 FROM payouts p WHERE p.technician_id = t.id AND p.status IN ('PENDING', 'APPROVED', 'PROCESSING')) ORDER BY t.id LIMIT ${n}`);
  expect(rows).toHaveLength(n);
  return rows.map((r) => r.id);
}

/** Tops the technician up (through the adjustment endpoint) and files a payout request through the domain. */
async function newPayout(technicianId: string, amount: number): Promise<Payout> {
  await finance.admin.payouts.adjust(technicianId, amount + 50_000, 'Test top-up');
  return withStore(async (store) => structuredClone(await requestPayout(store, (await store.technicians.get(technicianId))!, amount)));
}

describe('admin payments', () => {
  it('requires a session and the payments permission', async () => {
    await expectHttpError(s.anon.admin.payments.list(), 401);
    await expectHttpError((await s.customer()).api.admin.payments.list(), 401);
    await expectHttpError((await s.technician()).api.admin.payments.list(), 401);
    await expectHttpError(support.admin.payments.list(), 403);
    await expectHttpError(bookingManager.admin.payments.get('txn_x'), 403);
    await expectHttpError(ops.admin.payments.reconcile('2020-01-01', '2030-01-01'), 403); // view only
    await expectHttpError(ops.admin.payments.export({}), 403);
    await expectHttpError(s.anon.admin.payments.export({}), 401);
    await expectHttpError(s.anon.admin.payments.reconcile('2020-01-01', '2030-01-01'), 401);
  });

  it('lists transactions newest first with SQL pagination', async () => {
    const p1 = await ops.admin.payments.list({ pageSize: 7 });
    const p2 = await ops.admin.payments.list({ pageSize: 7, page: 2 });
    expect(p1).toMatchObject({ page: 1, pageSize: 7, total: await count('transactions') });
    expect(p1.items).toHaveLength(7);
    expect(p2.items.some((t) => p1.items.some((x) => x.id === t.id))).toBe(false);
    expect(p1.items[0]).toMatchObject({ id: expect.any(String), reference: expect.any(String), customer: { id: expect.any(String), name: expect.any(String) }, amount: expect.any(Number), method: expect.any(String), status: expect.any(String), type: expect.any(String), createdAt: expect.any(String) });
    const sorted = await ops.admin.payments.list({ pageSize: 50, sort: 'amount:asc' });
    expect(sorted.items.map((t) => t.amount)).toEqual([...sorted.items.map((t) => t.amount)].sort((a, b) => a - b));
  });

  it('filters by status, type, method, date range and search', async () => {
    const refunds = await finance.admin.payments.list({ type: 'REFUND', pageSize: 200 });
    expect(refunds.total).toBe(await count(`transactions WHERE doc->>'type' = 'REFUND'`));
    expect(refunds.total).toBeGreaterThan(0);
    expect(refunds.items.every((t) => t.type === 'REFUND')).toBe(true);

    const failed = await finance.admin.payments.list({ status: 'FAILED', pageSize: 200 });
    expect(failed.total).toBe(await count(`transactions WHERE doc->>'status' = 'FAILED'`));
    expect(failed.items.every((t) => t.status === 'FAILED')).toBe(true);

    const upi = await finance.admin.payments.list({ method: 'UPI', status: 'SUCCESS', type: 'PAYMENT', pageSize: 5 });
    expect(upi.total).toBe(await count(`transactions WHERE doc->>'method' = 'UPI' AND doc->>'status' = 'SUCCESS' AND doc->>'type' = 'PAYMENT'`));
    expect(upi.items.every((t) => t.method === 'UPI' && t.status === 'SUCCESS' && t.type === 'PAYMENT')).toBe(true);

    const from = dateKey(addDays(new Date(), -10));
    const to = dateKey(addDays(new Date(), -3));
    const all = (await sql<{ doc: Transaction }>('SELECT doc FROM transactions')).map((r) => r.doc);
    const ranged = await finance.admin.payments.list({ from, to, pageSize: 200 });
    expect(ranged.total).toBe(all.filter((t) => inRange(t.createdAt, from, to)).length);
    expect(ranged.total).toBeGreaterThan(0);
    expect(ranged.items.every((t) => inRange(t.createdAt, from, to))).toBe(true);
    expect((await finance.admin.payments.list({ from: '2001-01-01', to: '2001-01-31' })).total).toBe(0);

    const one = all[3]!;
    const found = await finance.admin.payments.list({ q: one.reference.toUpperCase() });
    expect(found.items.map((t) => t.id)).toContain(one.id);
  });

  it('returns a transaction by id or reference', async () => {
    const t = (await ops.admin.payments.list({ pageSize: 1 })).items[0]!;
    const byId = await ops.admin.payments.get(t.id);
    expect(byId).toEqual({ ...t, webhookEvents: [] });
    expect((await ops.admin.payments.get(t.reference)).id).toBe(t.id);
    await expectHttpError(ops.admin.payments.get('txn_nope'), 404, 'NOT_FOUND');
  });

  it('reconciles recorded gateway payments against their bookings and orders', async () => {
    await expectHttpError(finance.admin.payments.reconcile('', '2030-01-01'), 422, 'VALIDATION_ERROR');
    const from = dateKey(addDays(new Date(), -400));
    const to = dateKey(new Date());
    const before = await finance.admin.payments.reconcile(from, to);
    const inScope = (await sql<{ doc: Transaction }>('SELECT doc FROM transactions')).map((r) => r.doc).filter((t) => t.type === 'PAYMENT' && t.method !== 'PAY_AFTER_SERVICE' && inRange(t.createdAt, from, to)).length;
    expect(before.matched + before.mismatched.length).toBe(inScope);
    expect(before.mismatched.every((m) => typeof m.transactionId === 'string' && m.reason.length > 0)).toBe(true);

    // A payment that never completed, and a second capture for an already-paid booking, are both reported.
    const paid = (await sql<{ doc: Transaction }>(`SELECT doc FROM transactions WHERE type = 'PAYMENT' AND status = 'SUCCESS' AND booking_id IS NOT NULL AND method <> 'PAY_AFTER_SERVICE' ORDER BY seq LIMIT 1`))[0]!.doc;
    const stale = uid('txn');
    const dup = uid('txn');
    await withStore(async (store) => {
      store.transactions.add({ ...paid, id: stale, reference: 'order_stale', gatewayRef: 'order_stale', status: 'PENDING', createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString() });
      store.transactions.add({ ...paid, id: dup, reference: 'pay_twice', gatewayRef: 'pay_twice', createdAt: new Date().toISOString() });
    });
    const after = await finance.admin.payments.reconcile(from, to);
    expect(after.mismatched.find((m) => m.transactionId === stale)?.reason).toMatch(/pending/i);
    expect(after.mismatched.find((m) => m.transactionId === dup)?.reason).toMatch(/More than one captured payment for FX-/);
    expect(after.mismatched.length).toBe(before.mismatched.length + 2);
    expect(after.matched).toBe(before.matched);
    expect(await audited('Transaction', 'payments.reconcile', '*')).toBe(true);
    await withStore(async (store) => { store.transactions.remove(stale); store.transactions.remove(dup); });
  });

  it('exports the filtered transactions as a real CSV with safe escaping', async () => {
    const base = (await sql<{ doc: Transaction }>(`SELECT doc FROM transactions WHERE type = 'PAYMENT' AND booking_id IS NOT NULL ORDER BY seq LIMIT 1`))[0]!.doc;
    const evil = uid('txn');
    await withStore(async (store) => {
      store.transactions.add({ ...base, id: evil, reference: 'pay_csvcheck', gatewayRef: null, customer: { id: base.customer.id, name: '=HYPERLINK("http://evil.example","Pay"), Inc' }, createdAt: new Date().toISOString() });
    });
    try {
      const { url } = await finance.admin.payments.export({ q: 'pay_csvcheck' });
      const { key, res, bytes, parsed } = await download(url);
      expect(key).toMatch(/^exports\/payments-[0-9a-f]{32}\.csv$/);
      expect(res.status).toBe(200);
      const text = bytes.toString('utf8');
      expect(text.charCodeAt(0)).toBe(0xfeff);
      const lines = text.slice(1).trimEnd().split('\r\n');
      expect(lines[0]).toBe('Gateway ref,Date,Customer,Booking / order,Type,Method,Status,Amount (INR)');
      expect(lines).toHaveLength(2);
      // The formula is neutralised with a leading quote, and the field is quoted with doubled quotes.
      expect(lines[1]).toContain(`,"'=HYPERLINK(""http://evil.example"",""Pay""), Inc",`);
      expect(lines[1]!.startsWith('pay_csvcheck,')).toBe(true);
      expect(lines[1]!.endsWith(`,PAYMENT,${base.method},${base.status},${(base.amount / 100).toFixed(2)}`)).toBe(true);
      // The link is signed and short-lived.
      expect(Number(parsed.searchParams.get('expires')) - Date.now() / 1000).toBeLessThanOrEqual(900);
      expect((await fetch(`${s.baseUrl}/files/${key}?expires=${parsed.searchParams.get('expires')}&sig=0`)).status).toBe(403);
    } finally {
      await withStore(async (store) => { store.transactions.remove(evil); });
    }

    const refunds = await download((await finance.admin.payments.export({ type: 'REFUND', status: 'SUCCESS' })).url);
    const rows = refunds.bytes.toString('utf8').slice(1).trimEnd().split('\r\n');
    expect(rows.length - 1).toBe(await count(`transactions WHERE type = 'REFUND' AND status = 'SUCCESS'`));
    // Refund amounts are negative numbers and must stay numbers (no formula guard on them).
    expect(rows.slice(1).every((r) => /,REFUND,[A-Z_]+,SUCCESS,-\d+\.\d\d$/.test(r))).toBe(true);
  });
});

describe('admin payouts', () => {
  it('requires a session and the payouts permission', async () => {
    await expectHttpError(s.anon.admin.payouts.list(), 401);
    await expectHttpError(s.anon.admin.payouts.summary(), 401);
    await expectHttpError(support.admin.payouts.list(), 403);
    await expectHttpError(bookingManager.admin.payouts.summary(), 403);
    await expectHttpError(support.admin.payouts.get('po_001'), 403);
    await expectHttpError(support.admin.payouts.ledger('tech_x'), 403);
    // View-only roles cannot move money.
    const pending = (await ops.admin.payouts.list({ status: 'PENDING' })).items[0]!;
    await expectHttpError(ops.admin.payouts.approve(pending.id), 403);
    await expectHttpError(techManager.admin.payouts.reject(pending.id, 'No'), 403);
    await expectHttpError(ops.admin.payouts.markPaid(pending.id, 'UTR1', new Date().toISOString()), 403);
    await expectHttpError(ops.admin.payouts.adjust(pending.technician.id, 1000, 'Nope'), 403);
    await expectHttpError(s.anon.admin.payouts.approve(pending.id), 401);
    expect((await ops.admin.payouts.get(pending.id)).status).toBe('PENDING');
  });

  it('lists payouts with status and technician filters', async () => {
    const all = await ops.admin.payouts.list({ pageSize: 200 });
    expect(all.total).toBe(await count('payouts'));
    expect(all.items[0]).toMatchObject({ id: expect.any(String), technician: { id: expect.any(String), name: expect.any(String) }, amount: expect.any(Number), status: expect.any(String), requestedAt: expect.any(String), bankMasked: expect.any(String) });
    const pending = await ops.admin.payouts.list({ status: 'PENDING', pageSize: 200 });
    expect(pending.total).toBe(all.items.filter((p) => p.status === 'PENDING').length);
    expect(pending.total).toBeGreaterThan(0);
    expect(pending.items.every((p) => p.status === 'PENDING')).toBe(true);
    const technicianId = all.items[0]!.technician.id;
    const mine = await ops.admin.payouts.list({ technicianId, pageSize: 200 });
    expect(mine.items.map((p) => p.id).sort()).toEqual(all.items.filter((p) => p.technician.id === technicianId).map((p) => p.id).sort());
    expect((await ops.admin.payouts.list({ technicianId, status: 'PENDING' })).items.every((p) => p.technician.id === technicianId && p.status === 'PENDING')).toBe(true);
    const page = await ops.admin.payouts.list({ pageSize: 2, page: 2 });
    expect(page.items.map((p) => p.id)).toEqual(all.items.slice(2, 4).map((p) => p.id));
    expect((await ops.admin.payouts.list({ technicianId: 'tech_nobody' })).total).toBe(0);
  });

  it('summarises payouts and ledgers', async () => {
    const summary = await ops.admin.payouts.summary();
    const payouts = (await ops.admin.payouts.list({ pageSize: 200 })).items;
    const ledger = (await sql<{ doc: LedgerEntry }>('SELECT doc FROM ledger_entries')).map((r) => r.doc);
    const month = monthKey(new Date());
    expect(summary).toEqual({
      pendingAmount: payouts.filter((p) => p.status === 'PENDING').reduce((a, p) => a + p.amount, 0),
      pendingCount: payouts.filter((p) => p.status === 'PENDING').length,
      paidThisMonth: payouts.filter((p) => p.status === 'PAID' && p.processedAt && monthKey(p.processedAt) === month).reduce((a, p) => a + p.amount, 0),
      totalEarnings: ledger.filter((e) => e.type === 'CREDIT' || e.type === 'INCENTIVE').reduce((a, e) => a + e.amount, 0),
      totalDeductions: -ledger.filter((e) => e.type === 'COMMISSION' || (e.type === 'ADJUSTMENT' && e.amount < 0)).reduce((a, e) => a + e.amount, 0),
    });
    expect(summary.pendingCount).toBeGreaterThan(0);
    expect(summary.totalEarnings).toBeGreaterThan(summary.totalDeductions);
  });

  it('shows a technician ledger newest first and posts adjustments through the ledger', async () => {
    const [technicianId] = await freeTechnicians(1);
    const before = await balanceOf(technicianId!);
    await expectHttpError(finance.admin.payouts.adjust(technicianId!, 0, 'Zero'), 422, 'VALIDATION_ERROR');
    await expectHttpError(finance.admin.payouts.adjust(technicianId!, '500' as never, 'String'), 422, 'VALIDATION_ERROR');
    await expectHttpError(finance.admin.payouts.adjust(technicianId!, 500, '  '), 422, 'VALIDATION_ERROR');
    await expectHttpError(finance.admin.payouts.adjust('tech_nope', 500, 'Bonus'), 404, 'NOT_FOUND');
    expect(await balanceOf(technicianId!)).toBe(before);

    const credit = await finance.admin.payouts.adjust(technicianId!, 12_345, ' Festival bonus ');
    expect(credit).toMatchObject({ id: expect.any(String), type: 'ADJUSTMENT', description: 'Adjustment: Festival bonus', amount: 12_345, balanceAfter: before + 12_345 });
    const debit = await finance.admin.payouts.adjust(technicianId!, -2_345, 'Damaged part');
    expect(debit).toMatchObject({ amount: -2_345, balanceAfter: before + 10_000 });
    expect(await balanceOf(technicianId!)).toBe(before + 10_000);

    const page = await techManager.admin.payouts.ledger(technicianId!, { pageSize: 5 });
    expect(page.total).toBe(await count('ledger_entries WHERE owner_id = $1', [technicianId]));
    expect(page.items.slice(0, 2).map((e) => e.id)).toEqual([debit.id, credit.id]);
    expect(page.items.map((e) => e.at)).toEqual([...page.items.map((e) => e.at)].sort().reverse());
    const page2 = await techManager.admin.payouts.ledger(technicianId!, { pageSize: 5, page: 2 });
    expect(page2.items.some((e) => page.items.some((x) => x.id === e.id))).toBe(false);
    await expectHttpError(techManager.admin.payouts.ledger('tech_nope'), 404, 'NOT_FOUND');
    expect(await audited('Technician', 'ledger.adjust', technicianId)).toBe(true);
  });

  it('approves and pays a payout: one PAYOUT ledger entry and a lower balance', async () => {
    const [technicianId] = await freeTechnicians(1);
    const payout = await newPayout(technicianId!, 200_000);
    expect(payout.status).toBe('PENDING');
    const before = await balanceOf(technicianId!);

    // A payout must be approved before it can be paid, and paying needs a bank reference.
    await expectHttpError(finance.admin.payouts.markPaid(payout.id, 'UTR000', new Date().toISOString()), 409, 'INVALID_TRANSITION');
    const approved = await finance.admin.payouts.approve(payout.id);
    expect(approved).toMatchObject({ id: payout.id, status: 'APPROVED', amount: 200_000, processedAt: null, reference: null });
    await expectHttpError(finance.admin.payouts.approve(payout.id), 409, 'INVALID_TRANSITION');
    const missing = await expectHttpError(finance.admin.payouts.markPaid(payout.id, '  ', new Date().toISOString()), 422, 'VALIDATION_ERROR');
    expect(missing.body?.details?.reference).toBeTruthy();
    expect(await balanceOf(technicianId!)).toBe(before);

    const paidAt = new Date(Date.now() - 3_600_000).toISOString();
    const paid = await finance.admin.payouts.markPaid(payout.id, 'UTR123456789012', paidAt);
    expect(paid).toMatchObject({ id: payout.id, status: 'PAID', reference: 'UTR123456789012', processedAt: paidAt });
    expect(await balanceOf(technicianId!)).toBe(before - 200_000);
    expect(await payoutEntries(technicianId!, 'UTR123456789012')).toBe(1);

    const detail = await ops.admin.payouts.get(payout.id);
    expect(detail).toMatchObject({ id: payout.id, status: 'PAID' });
    const entry = detail.ledger.find((e) => e.type === 'PAYOUT' && e.description === 'Payout UTR123456789012');
    expect(entry).toMatchObject({ amount: -200_000, at: paidAt });
    expect(detail.ledger.map((e) => e.at)).toEqual([...detail.ledger.map((e) => e.at)].sort().reverse());
    expect(detail.ledger).toHaveLength(await count('ledger_entries WHERE owner_id = $1', [technicianId]));

    // Paid is final: no second payment, approval or rejection.
    await expectHttpError(finance.admin.payouts.markPaid(payout.id, 'UTR999', new Date().toISOString()), 409, 'ALREADY_PAID');
    await expectHttpError(finance.admin.payouts.approve(payout.id), 409, 'INVALID_TRANSITION');
    await expectHttpError(finance.admin.payouts.reject(payout.id, 'Too late'), 409, 'INVALID_TRANSITION');
    expect(await balanceOf(technicianId!)).toBe(before - 200_000);
    expect(await count(`ledger_entries WHERE owner_id = $1 AND type = 'PAYOUT' AND at >= $2`, [technicianId, paidAt])).toBe(1);

    expect(await count(`notifications WHERE owner_id = $1 AND doc->>'title' IN ('Payout approved', 'Payout transferred')`, [technicianId])).toBe(2);
    expect(await audited('Payout', 'payout.approve', payout.id)).toBe(true);
    expect(await audited('Payout', 'payout.paid', payout.id)).toBe(true);
    await expectHttpError(finance.admin.payouts.get('po_nope'), 404, 'NOT_FOUND');
    await expectHttpError(finance.admin.payouts.approve('po_nope'), 404, 'NOT_FOUND');
  });

  it('rejects a payout with a reason, after which it cannot be approved or paid', async () => {
    const [technicianId] = await freeTechnicians(1);
    const payout = await newPayout(technicianId!, 150_000);
    const before = await balanceOf(technicianId!);
    const e = await expectHttpError(finance.admin.payouts.reject(payout.id, '   '), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.reason).toBeTruthy();
    const rejected = await finance.admin.payouts.reject(payout.id, ' Bank details do not match ');
    expect(rejected).toMatchObject({ id: payout.id, status: 'REJECTED', reason: 'Bank details do not match', reference: null });
    expect(rejected.processedAt).toBeTruthy();

    await expectHttpError(finance.admin.payouts.approve(payout.id), 409, 'INVALID_TRANSITION');
    await expectHttpError(finance.admin.payouts.markPaid(payout.id, 'UTR555', new Date().toISOString()), 409, 'INVALID_TRANSITION');
    await expectHttpError(finance.admin.payouts.reject(payout.id, 'Again'), 409, 'INVALID_TRANSITION');
    expect(await balanceOf(technicianId!)).toBe(before);
    expect(await count(`ledger_entries WHERE owner_id = $1 AND type = 'PAYOUT' AND doc->>'description' = 'Payout UTR555'`, [technicianId])).toBe(0);
    expect(await audited('Payout', 'payout.reject', payout.id)).toBe(true);

    // An approved payout can still be rejected.
    const second = await newPayout(technicianId!, 150_000);
    await finance.admin.payouts.approve(second.id);
    expect((await finance.admin.payouts.reject(second.id, 'Technician asked to hold')).status).toBe('REJECTED');
  });

  it('never pays out more than the technician balance', async () => {
    const [technicianId] = await freeTechnicians(1);
    const payout = await newPayout(technicianId!, 300_000);
    await finance.admin.payouts.approve(payout.id);
    // A deduction after the request leaves less than the payout.
    const balance = await balanceOf(technicianId!);
    await finance.admin.payouts.adjust(technicianId!, -(balance - 100_000), 'Chargeback');
    expect(await balanceOf(technicianId!)).toBe(100_000);

    const e = await expectHttpError(finance.admin.payouts.markPaid(payout.id, 'UTR777', new Date().toISOString()), 409, 'INSUFFICIENT_BALANCE');
    expect(e.body?.message).toMatch(/exceeds/);
    expect((await finance.admin.payouts.get(payout.id)).status).toBe('APPROVED');
    expect(await balanceOf(technicianId!)).toBe(100_000);
    expect(await payoutEntries(technicianId!, 'UTR777')).toBe(0);

    // Once the balance covers it again the payout goes through, leaving exactly the difference.
    await finance.admin.payouts.adjust(technicianId!, 250_000, 'Chargeback reversed');
    expect((await finance.admin.payouts.markPaid(payout.id, 'UTR777', new Date().toISOString())).status).toBe('PAID');
    expect(await balanceOf(technicianId!)).toBe(50_000);
  });

  it('replays a repeated mark-paid with the same Idempotency-Key without a second ledger entry', async () => {
    const [technicianId] = await freeTechnicians(1);
    const payout = await newPayout(technicianId!, 120_000);
    await finance.admin.payouts.approve(payout.id);
    const before = await balanceOf(technicianId!);
    const send = () => s.raw('POST', `/admin/payouts/${payout.id}/paid`, { token: financeToken, body: { reference: 'UTRIDEM0001', paidAt: new Date().toISOString() }, headers: { 'Idempotency-Key': 'pay-once-1' } });
    const first = await send();
    const second = await send();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const a = await first.json() as Payout;
    expect(a).toMatchObject({ id: payout.id, status: 'PAID', reference: 'UTRIDEM0001' });
    expect(await second.json()).toEqual(a);
    expect(await payoutEntries(technicianId!, 'UTRIDEM0001')).toBe(1);
    expect(await balanceOf(technicianId!)).toBe(before - 120_000);
    expect(await count(`audit_logs WHERE action = 'payout.paid' AND entity_id = $1`, [payout.id])).toBe(1);
    // A different key is a new request and hits the state machine.
    const third = await s.raw('POST', `/admin/payouts/${payout.id}/paid`, { token: financeToken, body: { reference: 'UTRIDEM0001', paidAt: new Date().toISOString() }, headers: { 'Idempotency-Key': 'pay-once-2' } });
    expect(third.status).toBe(409);
    expect(await third.json()).toMatchObject({ code: 'ALREADY_PAID' });
    expect(await payoutEntries(technicianId!, 'UTRIDEM0001')).toBe(1);
  });
});

describe('admin reports', () => {
  const from = dateKey(addDays(new Date(), -21));
  const to = dateKey(new Date());
  const bookings = async () => (await sql<{ doc: Booking }>('SELECT doc FROM bookings')).map((r) => r.doc).filter((b) => inRange(b.scheduledStart, from, to));
  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

  it('requires a session and the reports permission', async () => {
    await expectHttpError(s.anon.admin.reports.run('revenue', { from, to }), 401);
    await expectHttpError(s.anon.admin.reports.technicianPerformance(from, to), 401);
    await expectHttpError(s.anon.admin.reports.export('revenue', 'csv', { from, to }), 401);
    await expectHttpError(support.admin.reports.run('revenue', { from, to }), 403);
    await expectHttpError(bookingManager.admin.reports.technicianPerformance(from, to), 403);
    await expectHttpError(support.admin.reports.export('revenue', 'csv', { from, to }), 403);
    await expectHttpError(techManager.admin.reports.export('revenue', 'csv', { from, to }), 403); // reports:view only
    expect((await techManager.admin.reports.run('revenue', { from, to })).columns.length).toBeGreaterThan(0);
  });

  it('returns the contract shape for every report type', async () => {
    const types = ['bookings', 'customers', 'technicians', 'revenue', 'commissions', 'payments', 'payouts', 'services', 'products', 'inventory', 'cancellations'];
    for (const type of types) {
      const r = await finance.admin.reports.run(type, { from, to });
      expect(r.columns.length, type).toBeGreaterThan(3);
      for (const c of r.columns) expect(c, type).toEqual({ key: expect.any(String), label: expect.any(String), type: expect.stringMatching(/^(text|number|money|date|percent)$/) });
      expect(r.rows.length, type).toBeGreaterThan(0);
      const keys = r.columns.map((c) => c.key).sort();
      for (const row of r.rows) {
        expect(Object.keys(row).sort(), type).toEqual(keys);
        for (const c of r.columns) expect(typeof row[c.key], `${type}.${c.key}`).toBe(c.type === 'number' || c.type === 'money' || c.type === 'percent' ? 'number' : 'string');
      }
      expect(Object.values(r.totals ?? {}).every((v) => typeof v === 'number' && Number.isFinite(v)), type).toBe(true);
      if (type === 'inventory') { expect(r.series).toBeUndefined(); continue; }
      expect(r.series!.length, type).toBeGreaterThan(0);
      for (const p of r.series!) expect(p, type).toEqual({ date: expect.any(String), value: expect.any(Number), secondary: expect.any(Number) });
      // Daily series cover every local day of the range, in order (the services chart is per category instead).
      if (type !== 'services') {
        expect(r.series, type).toHaveLength(22);
        expect(r.series![0]!.date, type).toBe(new Date(`${from}T00:00:00+05:30`).toISOString());
        expect(r.series![21]!.date, type).toBe(new Date(`${to}T00:00:00+05:30`).toISOString());
      }
    }
    await expectHttpError(finance.admin.reports.run('horoscope', { from, to }), 404, 'NOT_FOUND');
    await expectHttpError(finance.admin.reports.run('revenue', { from: '1900-01-01', to }), 422, 'VALIDATION_ERROR');
  });

  it('bookings report matches the stored bookings', async () => {
    const list = await bookings();
    const r = await finance.admin.reports.run('bookings', { from, to });
    expect(r.totals).toEqual({ amount: sum(list.map((b) => b.breakdown.total)), count: list.length });
    expect(r.rows).toHaveLength(list.length);
    const sample = list.find((b) => b.technician && b.items.length > 0)!;
    expect(r.rows.find((x) => x.reference === sample.reference)).toMatchObject({
      date: sample.scheduledStart, customer: sample.customer.name, service: sample.items.map((i) => i.serviceName).join(', '), technician: sample.technician!.name, status: sample.status, paymentStatus: sample.paymentStatus, amount: sample.breakdown.total,
    });
    expect(String(r.rows.find((x) => x.reference === sample.reference)!.category).length).toBeGreaterThan(0);
    // Series: bookings per local day, and how many of them are completed.
    const byDay = new Map<string, { value: number; secondary: number }>();
    for (const b of list) { const e = byDay.get(dateKey(b.scheduledStart)) ?? { value: 0, secondary: 0 }; e.value += 1; e.secondary += b.status === 'COMPLETED' ? 1 : 0; byDay.set(dateKey(b.scheduledStart), e); }
    for (const p of r.series!) expect({ value: p.value, secondary: p.secondary }).toEqual(byDay.get(dateKey(p.date)) ?? { value: 0, secondary: 0 });
    expect(sum(r.series!.map((p) => p.value))).toBe(list.length);
  });

  it('revenue report equals an independent computation, for each grouping', async () => {
    const done = (await bookings()).filter((b) => b.status === 'COMPLETED');
    expect(done.length).toBeGreaterThan(0);
    const expected = { bookings: done.length, gross: sum(done.map((b) => b.breakdown.total)), tax: sum(done.map((b) => b.breakdown.tax)), discount: sum(done.map((b) => b.breakdown.discount)), commission: sum(done.map((b) => b.commission?.platform ?? 0)), technician: sum(done.map((b) => b.commission?.technician ?? 0)) };
    const keyFor = { day: (at: string) => dateKey(at), week: (at: string) => `Week of ${weekKey(at)}`, month: (at: string) => monthKey(at) };
    for (const groupBy of ['day', 'week', 'month'] as const) {
      const r = await finance.admin.reports.run('revenue', { from, to, groupBy });
      expect(r.totals, groupBy).toEqual(expected);
      const groups = new Map<string, { bookings: number; gross: number; commission: number }>();
      for (const b of done) { const k = keyFor[groupBy](b.scheduledEnd); const g = groups.get(k) ?? { bookings: 0, gross: 0, commission: 0 }; g.bookings += 1; g.gross += b.breakdown.total; g.commission += b.commission?.platform ?? 0; groups.set(k, g); }
      expect(r.rows.map((x) => x.period), groupBy).toEqual([...groups.keys()].sort());
      for (const row of r.rows) expect({ bookings: row.bookings, gross: row.gross, commission: row.commission }, `${groupBy} ${row.period}`).toEqual(groups.get(String(row.period)));
      // Series points are the bucket starts at local midnight; values are gross revenue with commission as secondary.
      const bucket = { day: (at: string) => dateKey(at), week: (at: string) => weekKey(at), month: (at: string) => `${monthKey(at)}-01` }[groupBy];
      for (const p of r.series!) {
        const mine = done.filter((b) => bucket(b.scheduledEnd) === dateKey(p.date));
        expect({ value: p.value, secondary: p.secondary }, `${groupBy} ${p.date}`).toEqual({ value: sum(mine.map((b) => b.breakdown.total)), secondary: sum(mine.map((b) => b.commission?.platform ?? 0)) });
      }
    }
    const withDefaults = await s.raw('GET', '/admin/reports/revenue?groupBy=fortnight', { token: financeToken });
    expect(withDefaults.status).toBe(200);
    expect(((await withDefaults.json()) as { series: unknown[] }).series).toHaveLength(31); // last 30 days, daily
  });

  it('payments, payouts, commissions and cancellations totals match the store', async () => {
    const txns = (await sql<{ doc: Transaction }>('SELECT doc FROM transactions')).map((r) => r.doc).filter((t) => inRange(t.createdAt, from, to));
    const payments = await finance.admin.reports.run('payments', { from, to });
    expect(payments.totals).toEqual({ amount: sum(txns.filter((t) => t.status === 'SUCCESS').map((t) => (t.type === 'REFUND' ? -t.amount : t.amount))), count: txns.length });
    const refund = txns.find((t) => t.type === 'REFUND' && t.bookingId)!;
    const refundRow = payments.rows.find((x) => x.reference === refund.reference)!;
    expect(refundRow).toMatchObject({ type: 'REFUND', amount: -refund.amount, customer: refund.customer.name });
    expect(refundRow.linked).toBe((await sql<{ reference: string }>('SELECT reference FROM bookings WHERE id = $1', [refund.bookingId]))[0]!.reference);
    expect(sum(payments.series!.map((p) => p.value))).toBe(payments.totals!.amount);

    const allPayouts = (await sql<{ doc: Payout }>('SELECT doc FROM payouts')).map((r) => r.doc).filter((p) => inRange(p.requestedAt, from, to));
    const payouts = await finance.admin.reports.run('payouts', { from, to });
    expect(payouts.totals).toEqual({ amount: sum(allPayouts.map((p) => p.amount)), paid: sum(allPayouts.filter((p) => p.status === 'PAID').map((p) => p.amount)) });
    expect(payouts.rows.map((x) => x.id).sort()).toEqual(allPayouts.map((p) => p.id).sort());

    const list = await bookings();
    const done = list.filter((b) => b.status === 'COMPLETED');
    const commissions = await finance.admin.reports.run('commissions', { from, to });
    expect(commissions.totals).toEqual({ bookings: done.length, gross: sum(done.map((b) => b.breakdown.total)), commission: sum(done.map((b) => b.commission?.platform ?? 0)) });
    for (const row of commissions.rows) expect(row.rate).toBe(Math.round((Number(row.commission) / Number(row.gross)) * 1000) / 10);

    const cancelled = list.filter((b) => ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(b.status));
    const cancellations = await finance.admin.reports.run('cancellations', { from, to });
    const refunded = (await sql<{ doc: Transaction }>(`SELECT doc FROM transactions WHERE type = 'REFUND'`)).map((r) => r.doc).filter((t) => cancelled.some((b) => b.id === t.bookingId));
    expect(cancellations.totals).toEqual({ amount: sum(cancelled.map((b) => b.breakdown.total)), refunded: sum(refunded.map((t) => t.amount)), count: cancelled.length, rate: Math.round((cancelled.length / list.length) * 1000) / 10 });
    const one = cancelled.find((b) => b.timeline.some((e) => e.status === 'CANCELLED'))!;
    expect(cancellations.rows.find((x) => x.reference === one.reference)).toMatchObject({ cancelledBy: one.timeline.find((e) => e.status === 'CANCELLED')!.actor.type, reason: one.cancellationReason ?? '' });
  });

  it('customers, technicians, services, products and inventory reports match the store', async () => {
    const list = await bookings();
    const done = list.filter((b) => b.status === 'COMPLETED');
    const orders = (await admin.admin.shop.orders({ pageSize: 200 })).items.filter((o) => inRange(o.createdAt, from, to));

    const customers = await finance.admin.reports.run('customers', { from, to });
    expect(customers.totals).toEqual({ bookings: list.length, completed: done.length, orders: orders.length, spent: sum(done.map((b) => b.breakdown.total)) });
    expect(customers.rows.map((x) => Number(x.spent))).toEqual([...customers.rows.map((x) => Number(x.spent))].sort((a, b) => b - a));

    const technicians = await finance.admin.reports.run('technicians', { from, to });
    const eligible = (await sql<{ id: string }>(`SELECT id FROM technicians WHERE kyc_status IN ('APPROVED', 'SUSPENDED')`)).map((r) => r.id);
    const theirs = list.filter((b) => b.technician && eligible.includes(b.technician.id));
    expect(technicians.rows).toHaveLength(eligible.length);
    expect(technicians.totals).toEqual({
      jobs: theirs.length, completed: theirs.filter((b) => b.status === 'COMPLETED').length, cancelled: theirs.filter((b) => ['CANCELLED', 'REFUNDED'].includes(b.status)).length,
      earnings: sum(theirs.filter((b) => b.status === 'COMPLETED').map((b) => b.commission?.technician ?? 0)), commission: sum(theirs.filter((b) => b.status === 'COMPLETED').map((b) => b.commission?.platform ?? 0)),
    });

    const services = await finance.admin.reports.run('services', { from, to });
    const lineRevenue = sum(done.flatMap((b) => b.items.map((i) => i.unitPrice * i.quantity)));
    const pairs = new Set(list.flatMap((b) => b.items.map((i) => `${b.id}:${i.serviceId}`)));
    expect(services.totals).toEqual({ bookings: pairs.size, completed: new Set(done.flatMap((b) => b.items.map((i) => `${b.id}:${i.serviceId}`))).size, revenue: lineRevenue });
    expect(services.series).toHaveLength((await admin.admin.catalogue.categories()).length);
    expect(services.series!.map((p) => p.value)).toEqual([...services.series!.map((p) => p.value)].sort((a, b) => b - a));

    const sold = orders.filter((o) => !['CANCELLED', 'REFUNDED', 'RETURNED'].includes(o.status));
    const products = await finance.admin.reports.run('products', { from, to });
    expect(products.totals).toEqual({ orders: sum(sold.map((o) => o.items.length)), units: sum(sold.flatMap((o) => o.items.map((i) => i.quantity))), revenue: sum(sold.flatMap((o) => o.items.map((i) => i.unitPrice * i.quantity))) });
    expect(sum(products.series!.map((p) => p.value))).toBe(sum(sold.map((o) => o.total)));
    expect(sum(products.series!.map((p) => p.secondary ?? 0))).toBe(sold.length);

    const catalogue = (await sql<{ doc: Product }>('SELECT doc FROM products')).map((r) => r.doc);
    const inventory = await finance.admin.reports.run('inventory', { from, to });
    expect(inventory.totals).toEqual({ stock: sum(catalogue.map((p) => p.stock)), value: sum(catalogue.map((p) => p.stock * p.price)), low: catalogue.filter((p) => p.stock <= p.lowStockThreshold).length });
    expect(inventory.rows).toHaveLength(catalogue.length);
    expect(inventory.rows.map((x) => Number(x.stock))).toEqual([...inventory.rows.map((x) => Number(x.stock))].sort((a, b) => a - b));
  });

  it('reports technician performance', async () => {
    const perf = await techManager.admin.reports.technicianPerformance(from, to);
    const eligible = (await sql<{ id: string }>(`SELECT id FROM technicians WHERE kyc_status IN ('APPROVED', 'SUSPENDED')`)).map((r) => r.id);
    expect(perf.map((p) => p.technicianId).sort()).toEqual(eligible.sort());
    expect(perf.map((p) => p.earnings)).toEqual([...perf.map((p) => p.earnings)].sort((a, b) => b - a));
    const list = await bookings();
    for (const p of perf) {
      const mine = list.filter((b) => b.technician?.id === p.technicianId);
      const done = mine.filter((b) => b.status === 'COMPLETED');
      const onTime = done.filter((b) => { const arrived = b.timeline.find((e) => e.status === 'ARRIVED'); return !arrived || new Date(arrived.at).getTime() <= new Date(b.scheduledStart).getTime() + 15 * 60_000; }).length;
      expect(p).toEqual({
        technicianId: p.technicianId, name: expect.any(String), rating: expect.any(Number), jobs: done.length, earnings: sum(done.map((b) => b.commission?.technician ?? 0)),
        cancellations: mine.filter((b) => ['CANCELLED', 'REFUNDED'].includes(b.status)).length, onTimeRate: done.length ? Math.round((onTime / done.length) * 1000) / 10 : 100,
      });
    }
    expect(perf.some((p) => p.jobs > 0)).toBe(true);
    expect((await techManager.admin.reports.technicianPerformance('2001-01-01', '2001-01-31')).every((p) => p.jobs === 0 && p.earnings === 0 && p.onTimeRate === 100)).toBe(true);
  });

  it('exports a report as a fetchable CSV that matches the report', async () => {
    const report = await finance.admin.reports.run('revenue', { from, to, groupBy: 'week' });
    const { url } = await finance.admin.reports.export('revenue', 'csv', { from, to, groupBy: 'week' });
    const { key, res, bytes } = await download(url);
    expect(key).toMatch(/^exports\/revenue-[0-9a-f]{32}\.csv$/);
    expect(res.status).toBe(200);
    const lines = bytes.toString('utf8').slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toBe('Period,Completed,Gross revenue (INR),Tax (INR),Discounts (INR),Platform commission (INR),Technician earnings (INR)');
    expect(lines).toHaveLength(report.rows.length + 2);
    const first = report.rows[0]!;
    expect(lines[1]).toBe([first.period, first.bookings, ...['gross', 'tax', 'discount', 'commission', 'technician'].map((k) => (Number(first[k]) / 100).toFixed(2))].join(','));
    expect(lines.at(-1)).toBe(['Total', report.totals!.bookings, ...['gross', 'tax', 'discount', 'commission', 'technician'].map((k) => (report.totals![k]! / 100).toFixed(2))].join(','));
    expect(await count('files WHERE key = $1', [key])).toBe(1);

    // Text that looks like a formula is neutralised, wherever it comes from (here: a cancellation reason).
    const booking = (await bookings()).find((b) => b.status === 'CANCELLED')!;
    await withStore(async (store) => { (await store.bookings.get(booking.id))!.cancellationReason = '@SUM(1+1)*cmd|"/C calc"!A0\nsecond line'; });
    const cancellations = await download((await finance.admin.reports.export('cancellations', 'csv', { from, to })).url);
    expect(cancellations.bytes.toString('utf8')).toContain(`,"'@SUM(1+1)*cmd|""/C calc""!A0\nsecond line",`);
  });

  it('exports XLSX and PDF files, and validates the request', async () => {
    const xlsx = await download((await finance.admin.reports.export('payouts', 'xlsx', { from, to })).url);
    expect(xlsx.key).toMatch(/^exports\/payouts-[0-9a-f]{32}\.xlsx$/);
    expect(xlsx.res.status).toBe(200);
    expect(xlsx.bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(xlsx.bytes.includes('xl/worksheets/sheet1.xml')).toBe(true);

    const pdf = await download((await finance.admin.reports.export('bookings', 'pdf', { from, to })).url);
    expect(pdf.key).toMatch(/^exports\/bookings-[0-9a-f]{32}\.pdf$/);
    expect(pdf.res.headers.get('content-type')).toBe('application/pdf');
    expect(pdf.bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    expect(pdf.bytes.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);

    await expectHttpError(finance.admin.reports.export('revenue', 'docx' as never, { from, to }), 422, 'VALIDATION_ERROR');
    await expectHttpError(finance.admin.reports.export('horoscope', 'csv', { from, to }), 404, 'NOT_FOUND');
  });
});
