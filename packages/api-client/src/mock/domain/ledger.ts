/**
 * Technician ledger, earnings summaries and payout lifecycle.
 */
import type { EarningsSummary, LedgerEntry, Payout, SeriesPoint, Technician } from '../../types';
import { db } from '../db';
import { addDays, conflict, dateKey, formatInr, notFound, startOfDay, uid, validation } from '../util';
import { notify } from './auth';

export function ledgerOf(technicianId: string): LedgerEntry[] {
  return (db.ledger[technicianId] ??= []);
}
export function balanceOf(technicianId: string) {
  const l = ledgerOf(technicianId);
  return l.length ? (l[l.length - 1] as LedgerEntry).balanceAfter : 0;
}
export function postLedger(technicianId: string, e: Omit<LedgerEntry, 'id' | 'at' | 'balanceAfter'> & { at?: string }): LedgerEntry {
  const l = ledgerOf(technicianId);
  const entry: LedgerEntry = { id: uid('led'), at: e.at ?? new Date().toISOString(), type: e.type, description: e.description, amount: Math.round(e.amount), bookingId: e.bookingId, balanceAfter: balanceOf(technicianId) + Math.round(e.amount) };
  l.push(entry);
  return entry;
}

/** Amount locked in payouts that are not yet settled or rejected. */
export function lockedOf(technicianId: string) {
  return db.payouts.filter((p) => p.technician.id === technicianId && ['PENDING', 'APPROVED', 'PROCESSING'].includes(p.status)).reduce((s, p) => s + p.amount, 0);
}
export const availableOf = (technicianId: string) => Math.max(0, balanceOf(technicianId) - lockedOf(technicianId));

export function earningsSummary(tech: Technician): EarningsSummary {
  const l = ledgerOf(tech.id);
  const now = new Date();
  const today = startOfDay(now).getTime();
  const week = addDays(startOfDay(now), -6).getTime();
  const month = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const net = (from: number) => l.filter((e) => new Date(e.at).getTime() >= from && e.type !== 'PAYOUT').reduce((s, e) => s + e.amount, 0);
  const monthEntries = l.filter((e) => new Date(e.at).getTime() >= month);
  return {
    today: net(today), week: net(week), month: net(month), pending: lockedOf(tech.id), available: availableOf(tech.id),
    commissionDeducted: -monthEntries.filter((e) => e.type === 'COMMISSION').reduce((s, e) => s + e.amount, 0),
    incentives: monthEntries.filter((e) => e.type === 'INCENTIVE').reduce((s, e) => s + e.amount, 0),
    jobsCompleted: db.bookings.filter((b) => b.technician?.id === tech.id && b.status === 'COMPLETED' && new Date(b.scheduledEnd).getTime() >= month).length,
  };
}

export function earningsSeries(tech: Technician, range: 'day' | 'week' | 'month'): SeriesPoint[] {
  const l = ledgerOf(tech.id).filter((e) => e.type !== 'PAYOUT');
  const now = new Date();
  if (range === 'day') {
    const key = dateKey(now);
    const byHour = new Map<number, number>();
    for (const e of l) if (dateKey(e.at) === key) { const h = new Date(e.at).getHours(); byHour.set(h, (byHour.get(h) ?? 0) + e.amount); }
    return Array.from({ length: 12 }, (_, i) => { const h = 8 + i; const d = new Date(startOfDay(now)); d.setHours(h); return { date: d.toISOString(), value: byHour.get(h) ?? 0 }; });
  }
  const days = range === 'week' ? 7 : 30;
  const out: SeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(startOfDay(now), -i);
    const key = dateKey(d);
    const entries = l.filter((e) => dateKey(e.at) === key);
    out.push({ date: d.toISOString(), value: entries.reduce((s, e) => s + e.amount, 0), secondary: db.bookings.filter((b) => b.technician?.id === tech.id && b.status === 'COMPLETED' && dateKey(b.scheduledEnd) === key).length });
  }
  return out;
}

/* ---------------- Payouts ---------------- */
export function findPayout(id: string): Payout {
  const p = db.payouts.find((x) => x.id === id);
  if (!p) notFound('Payout');
  return p;
}

export function requestPayout(tech: Technician, amount: number): Payout {
  const min = db.settings.commission.minPayout;
  if (!Number.isFinite(amount) || amount <= 0) validation('Enter a valid amount', { amount: ['Must be greater than zero'] });
  if (amount < min) validation(`Minimum payout is ${formatInr(min)}`, { amount: [`Minimum ${formatInr(min)}`] });
  const available = availableOf(tech.id);
  if (amount > available) validation(`You can withdraw up to ${formatInr(available)}`, { amount: [`Exceeds available balance ${formatInr(available)}`] });
  if (!tech.bank) validation('Add your bank account before requesting a payout', { bank: ['Bank details missing'] });
  if (db.payouts.some((p) => p.technician.id === tech.id && p.status === 'PENDING')) conflict('PAYOUT_ALREADY_PENDING', 'You already have a payout request awaiting approval');
  const payout: Payout = { id: uid('po'), technician: { id: tech.id, name: tech.name, phone: tech.phone, avatarUrl: tech.avatarUrl ?? null }, amount: Math.round(amount), status: 'PENDING', requestedAt: new Date().toISOString(), processedAt: null, reference: null, reason: null, bankMasked: tech.bank.accountNumberMasked };
  db.payouts.unshift(payout);
  return payout;
}

export function approvePayout(p: Payout): Payout {
  if (p.status !== 'PENDING') conflict('INVALID_TRANSITION', `Only PENDING payouts can be approved (current: ${p.status})`);
  p.status = 'APPROVED';
  notify(p.technician.id, { title: 'Payout approved', body: `Your payout of ${formatInr(p.amount)} has been approved and will be transferred soon.`, type: 'PAYMENT' });
  return p;
}
export function rejectPayout(p: Payout, reason: string): Payout {
  if (!['PENDING', 'APPROVED'].includes(p.status)) conflict('INVALID_TRANSITION', `Only PENDING or APPROVED payouts can be rejected (current: ${p.status})`);
  if (!reason?.trim()) validation('A reason is required', { reason: ['Required'] });
  p.status = 'REJECTED'; p.reason = reason; p.processedAt = new Date().toISOString();
  notify(p.technician.id, { title: 'Payout rejected', body: reason, type: 'PAYMENT' });
  return p;
}
export function markPayoutPaid(p: Payout, reference: string, paidAt: string): Payout {
  if (p.status === 'PAID') conflict('ALREADY_PAID', `Payout ${p.id} was already marked paid (${p.reference ?? ''})`);
  if (!['APPROVED', 'PROCESSING'].includes(p.status)) conflict('INVALID_TRANSITION', `Only APPROVED payouts can be marked paid (current: ${p.status})`);
  if (!reference?.trim()) validation('Bank reference (UTR) is required', { reference: ['Required'] });
  const at = paidAt && !Number.isNaN(new Date(paidAt).getTime()) ? new Date(paidAt).toISOString() : new Date().toISOString();
  p.status = 'PAID'; p.reference = reference; p.processedAt = at;
  postLedger(p.technician.id, { type: 'PAYOUT', description: `Payout ${reference}`, amount: -p.amount, at });
  notify(p.technician.id, { title: 'Payout transferred', body: `${formatInr(p.amount)} has been transferred to your bank account (${reference}).`, type: 'PAYMENT' });
  return p;
}
