/**
 * Technician ledger, earnings summaries and payout lifecycle.
 *
 * Ledger rows live in `store.ledger` owned by the technician id. The balance is the sum of all entry
 * amounts (the same number as the newest `balanceAfter`). Order entries by `at`, never by insertion order.
 */
import type { EarningsSummary, LedgerEntry, Paginated, Payout, SeriesPoint, Technician } from '@fixit/api-client';
import { notify } from '../auth/guards';
import { conflict, notFound, validation } from '../http/errors';
import { addDays, dateKey, formatInr, startOfDay, uid } from '../http/util';
import type { AppStore, ListInput } from '../store/store';

const LOCKING_PAYOUT_STATUSES = ['PENDING', 'APPROVED', 'PROCESSING'] as const;

/**
 * Serialises balance changes for one technician: concurrent postings and payout requests wait here, so
 * `balanceAfter` and the available-balance check are computed from committed data.
 */
async function lockTechnician(store: AppStore, technicianId: string): Promise<void> {
  await store.sql('SELECT id FROM technicians WHERE id = $1 FOR UPDATE', [technicianId]);
}

/** All ledger entries of a technician, oldest first (the mock's array order). */
export function ledgerOf(store: AppStore, technicianId: string): Promise<LedgerEntry[]> {
  return store.ledger.find({ owner: technicianId }, { sort: 'at:asc' });
}

/** One page of a technician's ledger, newest first unless `input.sort` says otherwise. */
export function ledgerPage(store: AppStore, technicianId: string, input: ListInput): Promise<Paginated<LedgerEntry>> {
  return store.ledger.list({ ...input, sort: input.sort ?? 'at:desc' }, { owner: technicianId });
}

export async function balanceOf(store: AppStore, technicianId: string): Promise<number> {
  const rows = await store.sql<{ total: number | string | null }>('SELECT COALESCE(SUM(amount), 0) AS total FROM ledger_entries WHERE owner_id = $1', [technicianId]);
  return Number(rows[0]?.total ?? 0);
}

/** Appends a ledger entry with the running balance. Amounts are rounded to whole paise. */
export async function postLedger(store: AppStore, technicianId: string, e: Omit<LedgerEntry, 'id' | 'at' | 'balanceAfter'> & { at?: string }): Promise<LedgerEntry> {
  await lockTechnician(store, technicianId);
  const amount = Math.round(e.amount);
  const entry: LedgerEntry = { id: uid('led'), at: e.at ?? new Date().toISOString(), type: e.type, description: e.description, amount, balanceAfter: (await balanceOf(store, technicianId)) + amount };
  if (e.bookingId) entry.bookingId = e.bookingId;
  store.ledger.add(entry, { owner: technicianId });
  return entry;
}

/** Amount locked in payouts that are not yet settled or rejected. */
export async function lockedOf(store: AppStore, technicianId: string): Promise<number> {
  const open = await store.payouts.find({ technicianId, status: [...LOCKING_PAYOUT_STATUSES] });
  return open.reduce((s, p) => s + p.amount, 0);
}

export async function availableOf(store: AppStore, technicianId: string): Promise<number> {
  return Math.max(0, (await balanceOf(store, technicianId)) - (await lockedOf(store, technicianId)));
}

export async function earningsSummary(store: AppStore, tech: Technician): Promise<EarningsSummary> {
  const now = new Date();
  const today = startOfDay(now).getTime();
  const week = addDays(startOfDay(now), -6).getTime();
  const month = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const l = await store.ledger.find({ owner: tech.id, at: { gte: new Date(Math.min(week, month)) } });
  const net = (from: number) => l.filter((e) => new Date(e.at).getTime() >= from && e.type !== 'PAYOUT').reduce((s, e) => s + e.amount, 0);
  const monthEntries = l.filter((e) => new Date(e.at).getTime() >= month);
  return {
    today: net(today), week: net(week), month: net(month), pending: await lockedOf(store, tech.id), available: await availableOf(store, tech.id),
    commissionDeducted: -monthEntries.filter((e) => e.type === 'COMMISSION').reduce((s, e) => s + e.amount, 0),
    incentives: monthEntries.filter((e) => e.type === 'INCENTIVE').reduce((s, e) => s + e.amount, 0),
    jobsCompleted: await store.bookings.count({ technicianId: tech.id, status: 'COMPLETED', scheduledEnd: { gte: new Date(month) } }),
  };
}

export async function earningsSeries(store: AppStore, tech: Technician, range: 'day' | 'week' | 'month'): Promise<SeriesPoint[]> {
  const now = new Date();
  if (range === 'day') {
    const l = (await store.ledger.find({ owner: tech.id, at: { gte: startOfDay(now) } })).filter((e) => e.type !== 'PAYOUT');
    const key = dateKey(now);
    const byHour = new Map<number, number>();
    for (const e of l) if (dateKey(e.at) === key) { const h = new Date(e.at).getHours(); byHour.set(h, (byHour.get(h) ?? 0) + e.amount); }
    return Array.from({ length: 12 }, (_, i) => { const h = 8 + i; const d = new Date(startOfDay(now)); d.setHours(h); return { date: d.toISOString(), value: byHour.get(h) ?? 0 }; });
  }
  const days = range === 'week' ? 7 : 30;
  const from = addDays(startOfDay(now), -(days - 1));
  const l = (await store.ledger.find({ owner: tech.id, at: { gte: from } })).filter((e) => e.type !== 'PAYOUT');
  const completed = await store.bookings.find({ technicianId: tech.id, status: 'COMPLETED', scheduledEnd: { gte: from } });
  const out: SeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(startOfDay(now), -i);
    const key = dateKey(d);
    const entries = l.filter((e) => dateKey(e.at) === key);
    out.push({ date: d.toISOString(), value: entries.reduce((s, e) => s + e.amount, 0), secondary: completed.filter((b) => dateKey(b.scheduledEnd) === key).length });
  }
  return out;
}

/* ---------------- Payouts ---------------- */
export async function findPayout(store: AppStore, id: string): Promise<Payout> {
  const p = await store.payouts.get(id);
  if (!p) notFound('Payout');
  return p;
}

export async function requestPayout(store: AppStore, tech: Technician, amount: number): Promise<Payout> {
  const min = (await store.kv('settings')).commission.minPayout;
  if (!Number.isFinite(amount) || amount <= 0) validation('Enter a valid amount', { amount: ['Must be greater than zero'] });
  if (amount < min) validation(`Minimum payout is ${formatInr(min)}`, { amount: [`Minimum ${formatInr(min)}`] });
  await lockTechnician(store, tech.id);
  const available = await availableOf(store, tech.id);
  if (amount > available) validation(`You can withdraw up to ${formatInr(available)}`, { amount: [`Exceeds available balance ${formatInr(available)}`] });
  if (!tech.bank) validation('Add your bank account before requesting a payout', { bank: ['Bank details missing'] });
  if ((await store.payouts.count({ technicianId: tech.id, status: 'PENDING' })) > 0) conflict('PAYOUT_ALREADY_PENDING', 'You already have a payout request awaiting approval');
  const payout: Payout = { id: uid('po'), technician: { id: tech.id, name: tech.name, phone: tech.phone, avatarUrl: tech.avatarUrl ?? null }, amount: Math.round(amount), status: 'PENDING', requestedAt: new Date().toISOString(), processedAt: null, reference: null, reason: null, bankMasked: tech.bank.accountNumberMasked };
  store.payouts.add(payout);
  return payout;
}

export function approvePayout(store: AppStore, p: Payout): Payout {
  if (p.status !== 'PENDING') conflict('INVALID_TRANSITION', `Only PENDING payouts can be approved (current: ${p.status})`);
  p.status = 'APPROVED';
  notify(store, p.technician.id, { title: 'Payout approved', body: `Your payout of ${formatInr(p.amount)} has been approved and will be transferred soon.`, type: 'PAYMENT' });
  return p;
}

export function rejectPayout(store: AppStore, p: Payout, reason: string): Payout {
  if (!['PENDING', 'APPROVED'].includes(p.status)) conflict('INVALID_TRANSITION', `Only PENDING or APPROVED payouts can be rejected (current: ${p.status})`);
  if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
  p.status = 'REJECTED'; p.reason = reason; p.processedAt = new Date().toISOString();
  notify(store, p.technician.id, { title: 'Payout rejected', body: reason, type: 'PAYMENT' });
  return p;
}

export async function markPayoutPaid(store: AppStore, p: Payout, reference: string, paidAt: string): Promise<Payout> {
  if (p.status === 'PAID') conflict('ALREADY_PAID', `Payout ${p.id} was already marked paid (${p.reference ?? ''})`);
  if (!['APPROVED', 'PROCESSING'].includes(p.status)) conflict('INVALID_TRANSITION', `Only APPROVED payouts can be marked paid (current: ${p.status})`);
  if (!reference?.trim()) validation('Bank reference (UTR) is required', { reference: ['Required'] });
  const at = paidAt && !Number.isNaN(new Date(paidAt).getTime()) ? new Date(paidAt).toISOString() : new Date().toISOString();
  p.status = 'PAID'; p.reference = reference; p.processedAt = at;
  await postLedger(store, p.technician.id, { type: 'PAYOUT', description: `Payout ${reference}`, amount: -p.amount, at });
  notify(store, p.technician.id, { title: 'Payout transferred', body: `${formatInr(p.amount)} has been transferred to your bank account (${reference}).`, type: 'PAYMENT' });
  return p;
}

/**
 * Guard for settling a payout: the technician's ledger balance must still cover it. requestPayout() checks the
 * available balance when the request is made, but a later adjustment can leave less than was locked. Call this
 * right before markPayoutPaid(); it takes the same technician lock as postLedger(), so the check and the PAYOUT
 * entry are consistent. Does nothing unless the payout is APPROVED or PROCESSING, so markPayoutPaid() still
 * reports state errors (ALREADY_PAID, INVALID_TRANSITION).
 */
export async function assertPayoutCovered(store: AppStore, p: Payout): Promise<void> {
  if (!['APPROVED', 'PROCESSING'].includes(p.status)) return;
  await lockTechnician(store, p.technician.id);
  const balance = await balanceOf(store, p.technician.id);
  if (p.amount > balance) conflict('INSUFFICIENT_BALANCE', `Payout of ${formatInr(p.amount)} exceeds the technician's balance of ${formatInr(balance)}`, { amount: [`Balance is ${formatInr(balance)}`] });
}
