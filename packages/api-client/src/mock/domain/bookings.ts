/**
 * Booking rules: status machine, assignment, cancellation/refund, slots, suggestions.
 */
import type { Address, Booking, BookingItem, BookingStatus, BookingTimelineEvent, Customer, PaymentMethod, PriceBreakdown, Review, Service, Technician, TechnicianSuggestion, TimeSlot, Transaction } from '../../types';
import { db } from '../db';
import { DEFAULT_CHECKLIST, statusTitle } from '../seed/bookings';
import { addMinutes, conflict, dateKey, fail, hashString, iso, notFound, parseDate, startOfDay, uid, validation } from '../util';
import { notify } from './auth';
import { computeBreakdown, computeCommission, discountableBase, evaluateCoupon, serviceDuration, type CouponResult, type PricedLine } from './pricing';
import { postLedger } from './ledger';

export type Actor = BookingTimelineEvent['actor'];
export const SYSTEM_ACTOR: Actor = { type: 'SYSTEM', name: 'FixiT' };

export const ACTIVE_STATUSES: BookingStatus[] = ['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];
export const ASSIGNED_STATUSES: BookingStatus[] = ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];
const CANCELLABLE: BookingStatus[] = ['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED'];

const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['TECHNICIAN_ASSIGNED', 'CANCELLED'],
  TECHNICIAN_ASSIGNED: ['TECHNICIAN_ACCEPTED', 'CONFIRMED', 'CANCELLED'],
  TECHNICIAN_ACCEPTED: ['ON_THE_WAY', 'CONFIRMED', 'CANCELLED'],
  ON_THE_WAY: ['ARRIVED', 'CANCELLED'],
  ARRIVED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: ['REFUND_PENDING'],
  CANCELLED: ['REFUND_PENDING'],
  REFUND_PENDING: ['REFUNDED'],
  REFUNDED: [],
};
export const canTransition = (from: BookingStatus, to: BookingStatus) => TRANSITIONS[from].includes(to);

export function findBooking(id: string): Booking {
  const b = db.bookings.find((x) => x.id === id || x.reference === id);
  if (!b) notFound('Booking');
  return b;
}

export function addTimeline(b: Booking, status: BookingTimelineEvent['status'], actor: Actor, note?: string, title?: string) {
  const ev: BookingTimelineEvent = {
    id: uid('ev'), status, at: new Date().toISOString(), actor, note,
    title: title ?? (status === 'NOTE' ? 'Note added' : status === 'PAYMENT' ? 'Payment received' : status === 'REASSIGNED' ? 'Technician reassigned' : statusTitle(status)),
  };
  b.timeline.push(ev);
  b.updatedAt = ev.at;
  return ev;
}

export function transition(b: Booking, next: BookingStatus, actor: Actor, note?: string) {
  if (!canTransition(b.status, next)) conflict('INVALID_TRANSITION', `Cannot move booking ${b.reference} from ${b.status} to ${next}`, { status: [`${b.status} -> ${next} is not allowed`] });
  b.status = next;
  addTimeline(b, next, actor, note);
  if (next === 'COMPLETED') onCompleted(b, actor);
  return b;
}

function onCompleted(b: Booking, actor: Actor) {
  const extra = (b.extraWork ?? []).filter((e) => e.approvedByCustomer).reduce((s, e) => s + e.amount, 0);
  if (extra && b.breakdown.additionalCharges < extra) {
    // fold approved extra work into the final bill
    b.breakdown = { ...b.breakdown, additionalCharges: b.breakdown.additionalCharges + extra, tax: b.breakdown.tax + Math.round(extra * 0.18), total: b.breakdown.total + extra + Math.round(extra * 0.18) };
  }
  b.commission = computeCommission(b.breakdown, commissionRateFor(b), 4900);
  b.invoiceUrl = `https://mock.fixit.in/invoices/${b.id}.pdf`;
  if (b.paymentMethod !== 'PAY_AFTER_SERVICE') b.paymentStatus = 'PAID';
  const tech = b.technician ? db.technicians.find((t) => t.id === b.technician?.id) : undefined;
  if (tech) {
    tech.jobsCompleted += 1; tech.jobsThisMonth += 1; tech.currentLoad = Math.max(0, tech.currentLoad - 1);
    const gross = b.commission.platform + b.commission.technician;
    postLedger(tech.id, { type: 'CREDIT', description: `Job ${b.reference} · ${b.items[0]?.serviceName ?? 'Service'}`, amount: gross, bookingId: b.id });
    postLedger(tech.id, { type: 'COMMISSION', description: `Platform commission ${b.commission.ratePercent}% · ${b.reference}`, amount: -b.commission.platform, bookingId: b.id });
  }
  const customer = db.customers.find((c) => c.id === b.customer.id);
  if (customer) customer.totalSpent += b.breakdown.total;
  for (const it of b.items) { const s = db.services.find((x) => x.id === it.serviceId); if (s) s.completedCount += it.quantity; }
  notify(b.customer.id, { title: 'Service completed', body: `${b.items[0]?.serviceName ?? 'Your service'} is done. Rate your experience.`, type: 'BOOKING', link: `/bookings/${b.id}` });
  void actor;
}

export function commissionRateFor(b: Booking): number {
  const serviceIds = b.items.map((i) => i.serviceId);
  const categoryIds = serviceIds.map((id) => db.services.find((s) => s.id === id)?.categoryId);
  const active = db.commissionRules.filter((r) => r.active);
  const svcRule = active.find((r) => r.scope === 'SERVICE' && serviceIds.includes(r.scopeId ?? ''));
  if (svcRule) return svcRule.ratePercent;
  const catRule = active.find((r) => r.scope === 'CATEGORY' && categoryIds.includes(r.scopeId ?? ''));
  if (catRule) return catRule.ratePercent;
  return active.find((r) => r.scope === 'GLOBAL')?.ratePercent ?? db.settings.commission.defaultRatePercent;
}

/* ---------------- Slots ---------------- */
const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };

export function slotsFor(dateStr: string, durationMinutes = 60): TimeSlot[] {
  const day = startOfDay(parseDate(dateStr, new Date()));
  const key = dateKey(day);
  const { operatingHours, slotDurationMinutes } = db.settings.booking;
  const open = hm(operatingHours.start);
  const close = hm(operatingHours.end);
  const now = Date.now();
  const slots: TimeSlot[] = [];
  for (let t = open; t + Math.max(slotDurationMinutes, Math.min(durationMinutes, slotDurationMinutes)) <= close; t += slotDurationMinutes) {
    const start = addMinutes(day, t);
    const end = addMinutes(start, slotDurationMinutes);
    const id = slotId(key, t);
    const booked = db.bookings.filter((b) => ACTIVE_STATUSES.includes(b.status) && new Date(b.scheduledStart).getTime() === start.getTime()).length;
    const capacity = 3 + (hashString(id) % 3); // 3..5 technicians nominally free
    const capacityLeft = Math.max(0, capacity - booked - (hashString(`${id}x`) % 4 === 0 ? capacity : 0));
    const isPast = start.getTime() <= now + 30 * 60_000; // need 30 min lead time
    slots.push({ id, start: iso(start), end: iso(end), available: !isPast && capacityLeft > 0, capacityLeft: isPast ? 0 : capacityLeft });
  }
  return slots;
}
const slotId = (key: string, minutes: number) => `slot_${key}_${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}`;

export function resolveSlot(id: string | undefined, durationMinutes: number, opts: { allowPast?: boolean } = {}): { start: Date; end: Date } {
  if (!id) validation('Please choose a time slot', { slotId: ['Slot is required'] });
  const m = /^slot_(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})$/.exec(id);
  if (!m) validation('Invalid slot', { slotId: ['Unknown slot id'] });
  const day = parseDate(m[1] as string, new Date());
  const start = addMinutes(startOfDay(day), Number(m[2]) * 60 + Number(m[3]));
  const slot = slotsFor(m[1] as string, durationMinutes).find((s) => s.id === id);
  if (!slot) validation('That slot is outside operating hours', { slotId: ['Slot not available'] });
  if (!opts.allowPast && !slot.available) validation('That slot is no longer available. Please pick another time.', { slotId: ['Slot not available'] });
  return { start, end: addMinutes(start, durationMinutes) };
}

/* ---------------- Coupons ---------------- */
export function couponFor(code: string | null | undefined, customer: Customer | null, lines: PricedLine[], baseBreakdown: PriceBreakdown): CouponResult | null {
  if (!code) return null;
  const coupon = db.coupons.find((c) => c.code.toLowerCase() === code.toLowerCase());
  const customerBookingsCount = customer ? db.bookings.filter((b) => b.customer.id === customer.id && !['CANCELLED', 'REFUNDED'].includes(b.status)).length : 0;
  return evaluateCoupon({
    coupon, code, base: discountableBase(baseBreakdown), serviceIds: lines.map((l) => l.service.id), customerBookingsCount,
    customerUsage: coupon && customer ? db.couponUsage[`${coupon.id}:${customer.id}`] ?? 0 : 0, now: new Date(),
  });
}

/** Price a set of lines with optional coupon. strict=true throws 422 on an invalid coupon; otherwise attaches couponMessage. */
export function priceLines(lines: PricedLine[], customer: Customer | null, couponCode: string | null | undefined, strict: boolean): PriceBreakdown {
  const base = computeBreakdown({ lines, defaultTaxRate: db.settings.taxes.defaultRatePercent });
  if (!couponCode) return base;
  const result = couponFor(couponCode, customer, lines, base);
  if (!result) return base;
  if (!result.ok) {
    if (strict) fail(422, 'COUPON_INVALID', result.message, { couponCode: [result.message] });
    return { ...base, couponCode, couponMessage: result.message };
  }
  return computeBreakdown({ lines, discount: result.discount, couponCode: result.coupon.code, couponMessage: `${result.coupon.code} applied`, defaultTaxRate: db.settings.taxes.defaultRatePercent });
}

export function linesFrom(items: { serviceId: string; optionIds?: string[]; quantity?: number }[]): PricedLine[] {
  if (!items.length) validation('Your cart is empty', { items: ['Add at least one service'] });
  return items.map((it) => {
    const service = db.services.find((s) => s.id === it.serviceId || s.slug === it.serviceId);
    if (!service) notFound(`Service ${it.serviceId}`);
    if (!service.active) validation(`${service.name} is currently unavailable`, { serviceId: ['Service inactive'] });
    const optionIds = (it.optionIds ?? []).filter((o) => service.options.some((x) => x.id === o));
    return { service, optionIds, quantity: Math.max(1, Math.min(10, Math.floor(it.quantity ?? 1))) };
  });
}

/* ---------------- Creation ---------------- */
export interface CreateBookingInput { customer: Customer; lines: PricedLine[]; address: Address; slotId: string; paymentMethod: PaymentMethod; couponCode?: string | null; instructions?: string; actor: Actor }

export function createBooking(input: CreateBookingInput): Booking {
  const { customer, lines, address, actor } = input;
  if (!db.settings.booking.payAfterServiceEnabled && input.paymentMethod === 'PAY_AFTER_SERVICE') validation('Pay after service is currently disabled', { paymentMethod: ['Not available'] });
  const duration = serviceDuration(lines);
  const { start, end } = resolveSlot(input.slotId, duration);
  const breakdown = priceLines(lines, customer, input.couponCode, true);
  const items: BookingItem[] = lines.map((l) => ({
    serviceId: l.service.id, serviceName: l.service.name, optionNames: l.service.options.filter((o) => l.optionIds.includes(o.id)).map((o) => o.name),
    quantity: l.quantity, unitPrice: l.service.price + l.service.options.filter((o) => l.optionIds.includes(o.id)).reduce((s, o) => s + o.price, 0), durationMinutes: l.service.durationMinutes,
  }));
  const nextRef = 2001 + db.bookings.length;
  const id = uid('bk_new');
  const now = new Date();
  const freeHours = db.settings.booking.freeCancellationHours;
  const prepaid = input.paymentMethod !== 'PAY_AFTER_SERVICE';
  const booking: Booking = {
    id, reference: `FX-${nextRef}`, customer: { id: customer.id, name: customer.name, phone: customer.phone, avatarUrl: customer.avatarUrl ?? null }, items,
    address: { ...address }, scheduledStart: iso(start), scheduledEnd: iso(end), status: 'PENDING', paymentStatus: prepaid ? 'PENDING' : 'PAY_AFTER_SERVICE', paymentMethod: input.paymentMethod,
    breakdown, technician: null, instructions: input.instructions ?? address.instructions, startOtp: String(1000 + (hashString(id) % 9000)),
    createdAt: iso(now), updatedAt: iso(now), timeline: [], cancellationReason: null, review: null, commission: null, extraWork: [], photos: { before: [], after: [] },
    invoiceUrl: null, canCancelUntil: iso(addMinutes(start, -freeHours * 60)), canRescheduleUntil: iso(addMinutes(start, -freeHours * 60)),
  };
  booking.commission = computeCommission(breakdown, commissionRateFor(booking), 4900);
  addTimeline(booking, 'PENDING', actor);
  db.bookings.unshift(booking);
  db.checklists[id] = DEFAULT_CHECKLIST(lines[0]?.service as Service);
  if (breakdown.couponCode && breakdown.discount > 0) {
    const coupon = db.coupons.find((c) => c.code === breakdown.couponCode);
    if (coupon) { coupon.usedCount += 1; const k = `${coupon.id}:${customer.id}`; db.couponUsage[k] = (db.couponUsage[k] ?? 0) + 1; }
  }
  customer.bookingsCount += 1;
  // Pay-after-service bookings are confirmed immediately; prepaid ones confirm on payment verification.
  if (!prepaid) confirmBooking(booking, SYSTEM_ACTOR);
  return booking;
}

export function confirmBooking(b: Booking, actor: Actor) {
  if (b.status !== 'PENDING') return b;
  transition(b, 'CONFIRMED', actor);
  notify(b.customer.id, { title: 'Booking confirmed', body: `${b.reference} · ${b.items[0]?.serviceName ?? ''} on ${new Date(b.scheduledStart).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`, type: 'BOOKING', link: `/bookings/${b.id}` });
  if (db.settings.booking.autoAssign) autoAssign(b);
  return b;
}

export function recordPayment(b: Booking, method: PaymentMethod, gatewayRef: string | null, actor: Actor): Transaction {
  const txn: Transaction = { id: uid('txn'), bookingId: b.id, reference: gatewayRef ?? `pay_${uid('')}`, customer: { id: b.customer.id, name: b.customer.name }, amount: b.breakdown.total, method, status: 'SUCCESS', gatewayRef, createdAt: new Date().toISOString(), type: 'PAYMENT' };
  db.transactions.unshift(txn);
  b.paymentStatus = 'PAID';
  addTimeline(b, 'PAYMENT', actor, `${method} payment of ₹${(b.breakdown.total / 100).toFixed(0)} received`);
  return txn;
}

/* ---------------- Assignment ---------------- */
export function overlappingJob(tech: Technician, b: Booking): Booking | undefined {
  const s = new Date(b.scheduledStart).getTime();
  const e = new Date(b.scheduledEnd).getTime();
  return db.bookings.find((o) => o.id !== b.id && o.technician?.id === tech.id && ASSIGNED_STATUSES.includes(o.status) && new Date(o.scheduledStart).getTime() < e && new Date(o.scheduledEnd).getTime() > s);
}

export function assignTechnician(b: Booking, tech: Technician, actor: Actor, note?: string): Booking {
  if (!['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(b.status)) conflict('INVALID_TRANSITION', `Cannot assign a technician to a booking in status ${b.status}`);
  if (tech.kycStatus !== 'APPROVED' || !tech.active) conflict('TECHNICIAN_UNAVAILABLE', `${tech.name} is not an active, KYC-approved technician`);
  const busy = overlappingJob(tech, b);
  if (busy) conflict('TECHNICIAN_BUSY', `${tech.name} already has ${busy.reference} in this slot`, { technicianId: [`Busy ${new Date(busy.scheduledStart).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}–${new Date(busy.scheduledEnd).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`] });
  if (b.status === 'PENDING') transition(b, 'CONFIRMED', actor);
  const previous = b.technician;
  if (previous && previous.id !== tech.id) {
    const prevTech = db.technicians.find((t) => t.id === previous.id); if (prevTech) prevTech.currentLoad = Math.max(0, prevTech.currentLoad - 1);
    db.jobRequests = db.jobRequests.filter((r) => r.booking.id !== b.id);
    b.technician = pickTech(tech);
    b.status = 'TECHNICIAN_ASSIGNED';
    addTimeline(b, 'REASSIGNED', actor, note ?? `Reassigned from ${previous.name} to ${tech.name}`);
  } else if (previous && previous.id === tech.id) {
    conflict('ALREADY_ASSIGNED', `${tech.name} is already assigned to ${b.reference}`);
  } else {
    b.technician = pickTech(tech);
    transition(b, 'TECHNICIAN_ASSIGNED', actor, note ?? `${tech.name} assigned`);
  }
  tech.currentLoad += 1;
  db.jobRequests.unshift({ id: uid('req'), booking: b, expiresAt: iso(addMinutes(new Date(), Math.max(1, db.settings.booking.technicianResponseSeconds / 60) * 10)), expectedEarnings: b.commission?.technician ?? 0, distanceKm: fakeDistance(tech, b) });
  notify(tech.id, { title: 'New job request', body: `${b.reference} · ${b.items[0]?.serviceName ?? ''} in ${b.address.area}`, type: 'BOOKING', link: `/jobs/${b.id}` });
  notify(b.customer.id, { title: 'Technician assigned', body: `${tech.name} will handle your ${b.items[0]?.serviceName ?? 'service'}.`, type: 'BOOKING', link: `/bookings/${b.id}` });
  return b;
}
const pickTech = (t: Technician): Booking['technician'] => ({ id: t.id, name: t.name, phone: t.phone, avatarUrl: t.avatarUrl ?? null, rating: t.rating });

export function unassignTechnician(b: Booking, actor: Actor, reason: string): Booking {
  if (!b.technician || !['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(b.status)) conflict('INVALID_TRANSITION', `No technician can be removed from a booking in status ${b.status}`);
  const tech = db.technicians.find((t) => t.id === b.technician?.id);
  if (tech) tech.currentLoad = Math.max(0, tech.currentLoad - 1);
  const name = b.technician.name;
  b.technician = null;
  db.jobRequests = db.jobRequests.filter((r) => r.booking.id !== b.id);
  transition(b, 'CONFIRMED', actor, `${name} unassigned: ${reason}`);
  return b;
}

export function fakeDistance(tech: Technician, b: Booking) {
  const sameArea = tech.serviceAreaIds.some((a) => db.areas.find((x) => x.id === a)?.name === b.address.area);
  return Math.round(((sameArea ? 0.8 : 4) + (hashString(tech.id + b.id) % 60) / 10) * 10) / 10;
}

export function suggestTechnicians(b: Booking): TechnicianSuggestion[] {
  const categoryIds = [...new Set(b.items.map((i) => db.services.find((s) => s.id === i.serviceId)?.categoryId).filter((x): x is string => !!x))];
  const areaId = db.areas.find((a) => a.name === b.address.area || a.pincodes.includes(b.address.pincode))?.id;
  const day = dateKey(b.scheduledStart);
  const out: TechnicianSuggestion[] = db.technicians.filter((t) => t.kycStatus === 'APPROVED' && t.active).map((t) => {
    const reasons: string[] = [];
    const conflicts: string[] = [];
    let score = 0;
    const catMatch = t.categoryIds.some((c) => categoryIds.includes(c));
    if (catMatch) { score += 40; reasons.push(`Skilled in ${db.categories.find((c) => c.id === t.categoryIds.find((x) => categoryIds.includes(x)))?.name ?? 'this category'}`); }
    else conflicts.push('Different skill set');
    if (areaId && t.serviceAreaIds.includes(areaId)) { score += 25; reasons.push(`Serves ${b.address.area}`); } else conflicts.push(`Does not usually serve ${b.address.area}`);
    const jobsThatDay = db.bookings.filter((o) => o.technician?.id === t.id && ASSIGNED_STATUSES.includes(o.status) && dateKey(o.scheduledStart) === day).length;
    if (jobsThatDay <= 1) { score += 15; reasons.push(jobsThatDay === 0 ? 'No jobs that day' : '1 job that day'); } else { score += Math.max(0, 15 - jobsThatDay * 5); conflicts.push(`${jobsThatDay} jobs already that day`); }
    const busy = overlappingJob(t, b);
    if (busy) { score -= 50; conflicts.push(`Busy with ${busy.reference} ${new Date(busy.scheduledStart).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}–${new Date(busy.scheduledEnd).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`); }
    const distanceKm = fakeDistance(t, b);
    score += Math.max(0, 15 - distanceKm * 1.5);
    if (distanceKm <= 3) reasons.push(`${distanceKm} km away`);
    if (t.online) { score += 5; reasons.push('Online now'); } else conflicts.push('Offline');
    score += t.rating * 2;
    if (t.rating >= 4.5) reasons.push(`Rated ${t.rating}`);
    return { technician: t, distanceKm, score: Math.round(score), reasons, conflicts };
  });
  return out.sort((a, z) => z.score - a.score).slice(0, 8);
}

function autoAssign(b: Booking) {
  const best = suggestTechnicians(b).find((s) => s.conflicts.length === 0 || (!s.conflicts.some((c) => c.startsWith('Busy')) && s.reasons.some((r) => r.startsWith('Skilled'))));
  if (best) { try { assignTechnician(b, best.technician, SYSTEM_ACTOR, `Auto-assigned ${best.technician.name}`); } catch { /* leave unassigned */ } }
}

/* ---------------- Cancellation & refunds ---------------- */
export function cancelBooking(b: Booking, actor: Actor, reason: string, opts: { refund: boolean; byCustomer: boolean }): Booking {
  if (!CANCELLABLE.includes(b.status)) conflict('INVALID_TRANSITION', `A booking in status ${b.status} cannot be cancelled`);
  const now = Date.now();
  const windowClosed = b.canCancelUntil ? now > new Date(b.canCancelUntil).getTime() : false;
  if (opts.byCustomer && windowClosed && ['ON_THE_WAY', 'ARRIVED'].includes(b.status)) conflict('CANCELLATION_WINDOW_CLOSED', 'The technician is already on the way. Please contact support to cancel.');
  const feePercent = opts.byCustomer && windowClosed ? db.settings.booking.cancellationFeePercent : 0;
  const tech = b.technician ? db.technicians.find((t) => t.id === b.technician?.id) : undefined;
  if (tech) tech.currentLoad = Math.max(0, tech.currentLoad - 1);
  db.jobRequests = db.jobRequests.filter((r) => r.booking.id !== b.id);
  b.cancellationReason = reason;
  transition(b, 'CANCELLED', actor, feePercent ? `${reason} (late cancellation, ${feePercent}% fee applies)` : reason);
  if (opts.refund && b.paymentStatus === 'PAID') {
    const fee = Math.round(b.breakdown.total * feePercent / 100);
    refundBooking(b, b.breakdown.total - fee, feePercent ? `Refund after ${feePercent}% cancellation fee` : 'Full refund on cancellation', 'GATEWAY', null, actor);
  }
  notify(b.customer.id, { title: 'Booking cancelled', body: `${b.reference} has been cancelled.${opts.refund && b.paymentStatus !== 'PAY_AFTER_SERVICE' ? ' Your refund is being processed.' : ''}`, type: 'BOOKING', link: `/bookings/${b.id}` });
  return b;
}

export function refundBooking(b: Booking, amount: number, reason: string, mode: 'GATEWAY' | 'MANUAL', reference: string | null | undefined, actor: Actor): Transaction {
  if (!['COMPLETED', 'CANCELLED'].includes(b.status)) conflict('INVALID_TRANSITION', `Refunds are only possible for completed or cancelled bookings (current: ${b.status})`);
  if (b.paymentStatus !== 'PAID') conflict('NOT_REFUNDABLE', `Booking ${b.reference} has no captured payment to refund (payment status ${b.paymentStatus})`);
  if (amount <= 0 || amount > b.breakdown.total) validation('Refund amount must be between ₹1 and the paid total', { amount: [`Max refundable ${b.breakdown.total}`] });
  const txn: Transaction = { id: uid('txn'), bookingId: b.id, reference: reference ?? `rfnd_${uid('')}`, customer: { id: b.customer.id, name: b.customer.name }, amount, method: b.paymentMethod, status: 'PENDING', gatewayRef: mode === 'GATEWAY' ? `rfnd_${hashString(b.id + Date.now()).toString(16)}` : null, createdAt: new Date().toISOString(), type: 'REFUND' };
  db.transactions.unshift(txn);
  b.paymentStatus = 'REFUND_PENDING';
  transition(b, 'REFUND_PENDING', actor, `${reason} · ₹${(amount / 100).toFixed(0)} via ${mode === 'GATEWAY' ? 'payment gateway' : 'manual transfer'}`);
  const original = db.transactions.find((t) => t.bookingId === b.id && t.type === 'PAYMENT' && t.status === 'SUCCESS');
  // Simulate gateway settlement a few seconds later.
  const timer = setTimeout(() => {
    txn.status = 'SUCCESS';
    if (original) original.status = 'REFUNDED';
    if (b.status === 'REFUND_PENDING') { b.paymentStatus = 'REFUNDED'; transition(b, 'REFUNDED', SYSTEM_ACTOR, 'Refund credited to original payment method'); }
    notify(b.customer.id, { title: 'Refund processed', body: `₹${(amount / 100).toFixed(0)} has been refunded for ${b.reference}.`, type: 'PAYMENT', link: `/bookings/${b.id}` });
  }, 4000);
  if (typeof timer === 'object' && timer && 'unref' in timer) (timer as { unref(): void }).unref();
  return txn;
}

/* ---------------- Reschedule ---------------- */
export function rescheduleBooking(b: Booking, slotId: string, actor: Actor, reason?: string, opts: { byCustomer?: boolean } = {}): Booking {
  if (!['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(b.status)) conflict('INVALID_TRANSITION', `A booking in status ${b.status} cannot be rescheduled`);
  if (opts.byCustomer && b.canRescheduleUntil && Date.now() > new Date(b.canRescheduleUntil).getTime()) conflict('RESCHEDULE_WINDOW_CLOSED', 'Rescheduling is only possible up to 2 hours before the slot. Please contact support.');
  const rescheduled = b.timeline.filter((e) => e.status === 'NOTE' && e.title === 'Rescheduled').length;
  if (opts.byCustomer && rescheduled >= db.settings.booking.rescheduleLimit) conflict('RESCHEDULE_LIMIT', `This booking has already been rescheduled ${rescheduled} time(s)`);
  const duration = b.items.reduce((s, i) => s + i.durationMinutes * i.quantity, 0) || 60;
  const { start, end } = resolveSlot(slotId, duration);
  const tech = b.technician ? db.technicians.find((t) => t.id === b.technician?.id) : undefined;
  const old = b.scheduledStart;
  b.scheduledStart = iso(start); b.scheduledEnd = iso(end);
  if (tech && overlappingJob(tech, b)) {
    // technician can't make the new slot: drop back to CONFIRMED and let ops reassign
    b.scheduledStart = old;
    const busy = overlappingJob(tech, b);
    b.scheduledStart = iso(start);
    if (busy) { tech.currentLoad = Math.max(0, tech.currentLoad - 1); b.technician = null; b.status = 'CONFIRMED'; addTimeline(b, 'CONFIRMED', SYSTEM_ACTOR, `${tech.name} unavailable at the new time; awaiting reassignment`); }
  }
  const freeHours = db.settings.booking.freeCancellationHours;
  b.canCancelUntil = iso(addMinutes(start, -freeHours * 60)); b.canRescheduleUntil = iso(addMinutes(start, -freeHours * 60));
  addTimeline(b, 'NOTE', actor, `${reason ? `${reason}. ` : ''}Moved from ${new Date(old).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} to ${start.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`, 'Rescheduled');
  return b;
}

/* ---------------- Reviews ---------------- */
export function addReview(b: Booking, rating: number, comment: string | undefined): Review {
  if (b.status !== 'COMPLETED') conflict('INVALID_TRANSITION', 'You can only review a completed booking');
  if (b.review) conflict('ALREADY_REVIEWED', 'This booking has already been reviewed');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) validation('Rating must be between 1 and 5', { rating: ['1 to 5'] });
  const review: Review = { id: uid('rev'), bookingId: b.id, rating, comment: comment?.trim() || undefined, createdAt: new Date().toISOString(), customerName: b.customer.name, technicianName: b.technician?.name, serviceName: b.items[0]?.serviceName, flagged: false, reply: null };
  b.review = review;
  db.reviews.unshift(review);
  const tech = b.technician ? db.technicians.find((t) => t.id === b.technician?.id) : undefined;
  if (tech) { tech.rating = Math.round(((tech.rating * tech.ratingCount + rating) / (tech.ratingCount + 1)) * 10) / 10; tech.ratingCount += 1; }
  for (const it of b.items) { const s = db.services.find((x) => x.id === it.serviceId); if (s) { s.rating = Math.round(((s.rating * s.ratingCount + rating) / (s.ratingCount + 1)) * 10) / 10; s.ratingCount += 1; } }
  return review;
}
