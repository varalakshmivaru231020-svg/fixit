/**
 * Booking rules: status machine, assignment, cancellation/refund, slots, suggestions, job requests.
 *
 * Ported from packages/api-client/src/mock/domain/bookings.ts. Every function that reads data takes the
 * request's store first. Documents passed in (booking, technician, customer) must be the tracked ones
 * loaded through that store: mutating them is how changes are saved.
 */
import { randomInt } from 'node:crypto';
import type { Address, Booking, BookingItem, BookingStatus, BookingTimelineEvent, ChecklistItem, Customer, JobRequest, PaymentMethod, PriceBreakdown, Review, Service, ServiceArea, Technician, TechnicianSuggestion, TimeSlot, Transaction } from '@fixit/api-client';
import { notify } from '../auth/guards';
import { ApiFailure, conflict, fail, notFound, validation } from '../http/errors';
import { addMinutes, clone, dateKey, hashString, iso, parseDate, startOfDay, uid } from '../http/util';
import type { GatewayOrder, PaymentGateway } from '../services';
import type { JobRequestDoc } from '../store/collections';
import type { AppStore } from '../store/store';
import { postLedger } from './ledger';
import { capturedPayment, claimGatewayPayment, openGatewayPayment, type PaymentProof } from './payments';
import { computeBreakdown, computeCommission, discountableBase, evaluateCoupon, serviceDuration, type CouponResult, type PricedLine } from './pricing';
import { nextReference } from './references';

export type Actor = BookingTimelineEvent['actor'];
export const SYSTEM_ACTOR: Actor = { type: 'SYSTEM', name: 'FixiT' };

export const ACTIVE_STATUSES: BookingStatus[] = ['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];
export const ASSIGNED_STATUSES: BookingStatus[] = ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'];
const CANCELLABLE: BookingStatus[] = ['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED'];

/** Minimum platform fee per booking used for the commission snapshot (same constant as the mock). */
export const MIN_PLATFORM_FEE = 4900;
/** Seeded bookings are FX-2001 onwards; new references continue after the highest existing one. */
export const BOOKING_REF_PREFIX = 'FX-';
export const BOOKING_REF_START = 2001;
/** Note written when a job request times out (docs/02-user-flows.md, flow 5 step 7). */
export const REQUEST_TIMEOUT_REASON = 'No response from technician';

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

const STATUS_TITLES: Record<BookingStatus, string> = {
  PENDING: 'Booking placed', CONFIRMED: 'Booking confirmed', TECHNICIAN_ASSIGNED: 'Technician assigned', TECHNICIAN_ACCEPTED: 'Technician accepted the job',
  ON_THE_WAY: 'Technician on the way', ARRIVED: 'Technician arrived', IN_PROGRESS: 'Work started', COMPLETED: 'Work completed',
  CANCELLED: 'Booking cancelled', REFUND_PENDING: 'Refund initiated', REFUNDED: 'Refund completed',
};
export const statusTitle = (s: BookingStatus) => STATUS_TITLES[s];

export const DEFAULT_CHECKLIST = (service: Service): ChecklistItem[] => [
  { id: 'chk_1', label: 'Confirm issue with customer', required: true, done: false },
  { id: 'chk_2', label: `Inspect ${service.categoryName.toLowerCase()} unit / area`, required: true, done: false },
  { id: 'chk_3', label: 'Take before photos', required: true, done: false },
  { id: 'chk_4', label: 'Complete service as per checklist', required: true, done: false },
  { id: 'chk_5', label: 'Clean up work area', required: false, done: false },
  { id: 'chk_6', label: 'Take after photos and explain warranty', required: true, done: false },
];

const timeOf = (d: Date | string) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dateTimeOf = (d: Date | string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const rupeesOf = (paise: number) => `₹${(paise / 100).toFixed(0)}`;

/** Booking by id or reference (FX-…). Throws 404. */
export async function findBooking(store: AppStore, id: string): Promise<Booking> {
  const b = (await store.bookings.get(id)) ?? (id ? await store.bookings.findOne({ reference: id }) : undefined);
  if (!b) notFound('Booking');
  return b;
}

/** The checklist of a booking (created from the first service's default on first use). The returned array is tracked. */
export async function checklistFor(store: AppStore, b: Booking): Promise<ChecklistItem[]> {
  const existing = await store.checklists.get(b.id);
  if (existing) return existing.items;
  const svc = await store.services.get(b.items[0]?.serviceId);
  return store.checklists.add({ items: svc ? DEFAULT_CHECKLIST(svc) : [] }, { id: b.id }).items;
}

/** Appends a timeline event and bumps updatedAt. No data access. */
export function addTimeline(b: Booking, status: BookingTimelineEvent['status'], actor: Actor, note?: string, title?: string): BookingTimelineEvent {
  const ev: BookingTimelineEvent = {
    id: uid('ev'), status, at: new Date().toISOString(), actor, note,
    title: title ?? (status === 'NOTE' ? 'Note added' : status === 'PAYMENT' ? 'Payment received' : status === 'REASSIGNED' ? 'Technician reassigned' : statusTitle(status)),
  };
  b.timeline.push(ev);
  b.updatedAt = ev.at;
  return ev;
}

/** Moves a booking through the status machine (409 INVALID_TRANSITION otherwise). COMPLETED also settles the job. */
export async function transition(store: AppStore, b: Booking, next: BookingStatus, actor: Actor, note?: string): Promise<Booking> {
  if (!canTransition(b.status, next)) conflict('INVALID_TRANSITION', `Cannot move booking ${b.reference} from ${b.status} to ${next}`, { status: [`${b.status} -> ${next} is not allowed`] });
  b.status = next;
  addTimeline(b, next, actor, note);
  if (next === 'COMPLETED') await onCompleted(store, b);
  return b;
}

async function technicianOf(store: AppStore, b: Booking): Promise<Technician | undefined> {
  return b.technician ? store.technicians.get(b.technician.id) : undefined;
}

async function onCompleted(store: AppStore, b: Booking): Promise<void> {
  const extra = (b.extraWork ?? []).filter((e) => e.approvedByCustomer).reduce((s, e) => s + e.amount, 0);
  if (extra && b.breakdown.additionalCharges < extra) {
    // fold approved extra work into the final bill
    b.breakdown = { ...b.breakdown, additionalCharges: b.breakdown.additionalCharges + extra, tax: b.breakdown.tax + Math.round(extra * 0.18), total: b.breakdown.total + extra + Math.round(extra * 0.18) };
  }
  b.commission = computeCommission(b.breakdown, await commissionRateFor(store, b), MIN_PLATFORM_FEE);
  b.invoiceUrl = `https://mock.fixit.in/invoices/${b.id}.pdf`;
  // Completion never invents a payment (the mock did). Prepaid bookings are PAID by verifyBookingPayment, pay-after-service
  // ones by the technician's collect-payment or an admin's recorded payment; an unpaid completed booking stays visible as such.
  const tech = await technicianOf(store, b);
  if (tech) {
    tech.jobsCompleted += 1; tech.jobsThisMonth += 1; tech.currentLoad = Math.max(0, tech.currentLoad - 1);
    const gross = b.commission.platform + b.commission.technician;
    const at = new Date();
    await postLedger(store, tech.id, { type: 'CREDIT', description: `Job ${b.reference} · ${b.items[0]?.serviceName ?? 'Service'}`, amount: gross, bookingId: b.id, at: iso(at) });
    // One millisecond later so the pair keeps its order when the ledger is sorted by time.
    await postLedger(store, tech.id, { type: 'COMMISSION', description: `Platform commission ${b.commission.ratePercent}% · ${b.reference}`, amount: -b.commission.platform, bookingId: b.id, at: iso(new Date(at.getTime() + 1)) });
  }
  const customer = await store.customers.get(b.customer.id);
  if (customer) customer.totalSpent += b.breakdown.total;
  for (const it of b.items) { const s = await store.services.get(it.serviceId); if (s) s.completedCount += it.quantity; }
  notify(store, b.customer.id, { title: 'Service completed', body: `${b.items[0]?.serviceName ?? 'Your service'} is done. Rate your experience.`, type: 'BOOKING', link: `/bookings/${b.id}` });
}

/** Commission rate for a booking: active SERVICE rule, else CATEGORY rule, else GLOBAL rule, else the settings default. */
export async function commissionRateFor(store: AppStore, b: Booking): Promise<number> {
  const serviceIds = b.items.map((i) => i.serviceId);
  const categoryIds: (string | undefined)[] = [];
  for (const id of serviceIds) categoryIds.push((await store.services.get(id))?.categoryId);
  const active = await store.commissionRules.find({ active: true });
  const svcRule = active.find((r) => r.scope === 'SERVICE' && serviceIds.includes(r.scopeId ?? ''));
  if (svcRule) return svcRule.ratePercent;
  const catRule = active.find((r) => r.scope === 'CATEGORY' && categoryIds.includes(r.scopeId ?? ''));
  if (catRule) return catRule.ratePercent;
  return active.find((r) => r.scope === 'GLOBAL')?.ratePercent ?? (await store.kv('settings')).commission.defaultRatePercent;
}

/* ---------------- Slots ---------------- */
const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
const slotId = (key: string, minutes: number) => `slot_${key}_${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}`;

/** Slots of one local day (YYYY-MM-DD or ISO). Capacity uses the mock's nominal 3..5 technicians per slot. */
export async function slotsFor(store: AppStore, dateStr: string, durationMinutes = 60): Promise<TimeSlot[]> {
  const day = startOfDay(parseDate(dateStr, new Date()));
  const key = dateKey(day);
  const { operatingHours, slotDurationMinutes } = (await store.kv('settings')).booking;
  const open = hm(operatingHours.start);
  const close = hm(operatingHours.end);
  const now = Date.now();
  const marks = ACTIVE_STATUSES.map((_, i) => `$${i + 3}`).join(', ');
  const rows = await store.sql<{ at: Date | string; n: number | string }>(
    `SELECT scheduled_start AS at, count(*) AS n FROM bookings WHERE scheduled_start >= $1 AND scheduled_start < $2 AND status IN (${marks}) GROUP BY scheduled_start`,
    [iso(day), iso(addMinutes(day, 24 * 60)), ...ACTIVE_STATUSES],
  );
  const bookedAt = new Map<number, number>();
  for (const r of rows) bookedAt.set(new Date(r.at).getTime(), Number(r.n));
  const slots: TimeSlot[] = [];
  for (let t = open; t + Math.max(slotDurationMinutes, Math.min(durationMinutes, slotDurationMinutes)) <= close; t += slotDurationMinutes) {
    const start = addMinutes(day, t);
    const end = addMinutes(start, slotDurationMinutes);
    const id = slotId(key, t);
    const booked = bookedAt.get(start.getTime()) ?? 0;
    const capacity = 3 + (hashString(id) % 3); // 3..5 technicians nominally free
    const capacityLeft = Math.max(0, capacity - booked - (hashString(`${id}x`) % 4 === 0 ? capacity : 0));
    const isPast = start.getTime() <= now + 30 * 60_000; // need 30 min lead time
    slots.push({ id, start: iso(start), end: iso(end), available: !isPast && capacityLeft > 0, capacityLeft: isPast ? 0 : capacityLeft });
  }
  return slots;
}

/** Validates a slot id and returns the booking window. 422 when missing, malformed, outside hours or (unless allowPast) unavailable. */
export async function resolveSlot(store: AppStore, id: string | undefined, durationMinutes: number, opts: { allowPast?: boolean } = {}): Promise<{ start: Date; end: Date }> {
  if (!id) validation('Please choose a time slot', { slotId: ['Slot is required'] });
  const m = /^slot_(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})$/.exec(id);
  if (!m) validation('Invalid slot', { slotId: ['Unknown slot id'] });
  const day = parseDate(m[1] as string, new Date());
  const start = addMinutes(startOfDay(day), Number(m[2]) * 60 + Number(m[3]));
  const slot = (await slotsFor(store, m[1] as string, durationMinutes)).find((s) => s.id === id);
  if (!slot) validation('That slot is outside operating hours', { slotId: ['Slot not available'] });
  if (!opts.allowPast && !slot.available) validation('That slot is no longer available. Please pick another time.', { slotId: ['Slot not available'] });
  return { start, end: addMinutes(start, durationMinutes) };
}

/* ---------------- Coupons ---------------- */
export const couponUsageKey = (couponId: string, customerId: string) => `${couponId}:${customerId}`;

/** Counts one redemption of `code` by `customer` (coupon total and per-customer usage). Shared by bookings and shop orders. */
export async function recordCouponUse(store: AppStore, code: string, customerId: string): Promise<void> {
  // Loaded through the store and mutated, so a concurrent redemption makes this request retry and re-check the limits.
  const coupon = await store.coupons.findOne({ code: code.toUpperCase() });
  if (!coupon) return;
  coupon.usedCount += 1;
  const k = couponUsageKey(coupon.id, customerId);
  const usage = await store.couponUsage.get(k);
  if (usage) usage.count += 1; else store.couponUsage.add({ count: 1 }, { id: k });
}

/** Evaluates a coupon code for these lines. null when no code was given. Reads only. */
export async function couponFor(store: AppStore, code: string | null | undefined, customer: Customer | null, lines: PricedLine[], baseBreakdown: PriceBreakdown): Promise<CouponResult | null> {
  if (!code) return null;
  const coupon = await store.coupons.findOne({ code: code.toUpperCase() });
  const customerBookingsCount = customer ? await store.bookings.count({ customerId: customer.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } }) : 0;
  const customerUsage = coupon && customer ? (await store.couponUsage.get(couponUsageKey(coupon.id, customer.id)))?.count ?? 0 : 0;
  return evaluateCoupon({ coupon, code, base: discountableBase(baseBreakdown), serviceIds: lines.map((l) => l.service.id), customerBookingsCount, customerUsage, now: new Date() });
}

/** Price a set of lines with optional coupon. strict=true throws 422 COUPON_INVALID on an invalid coupon; otherwise attaches couponMessage. */
export async function priceLines(store: AppStore, lines: PricedLine[], customer: Customer | null, couponCode: string | null | undefined, strict: boolean): Promise<PriceBreakdown> {
  const defaultTaxRate = (await store.kv('settings')).taxes.defaultRatePercent;
  const base = computeBreakdown({ lines, defaultTaxRate });
  if (!couponCode) return base;
  const result = await couponFor(store, couponCode, customer, lines, base);
  if (!result) return base;
  if (!result.ok) {
    if (strict) fail(422, 'COUPON_INVALID', result.message, { couponCode: [result.message] });
    return { ...base, couponCode, couponMessage: result.message };
  }
  return computeBreakdown({ lines, discount: result.discount, couponCode: result.coupon.code, couponMessage: `${result.coupon.code} applied`, defaultTaxRate });
}

/** Resolves cart/request items to priced lines (service by id or slug). 422 when empty or a service is inactive, 404 when unknown. */
export async function linesFrom(store: AppStore, items: { serviceId: string; optionIds?: string[]; quantity?: number }[]): Promise<PricedLine[]> {
  if (!items.length) validation('Your cart is empty', { items: ['Add at least one service'] });
  const lines: PricedLine[] = [];
  for (const it of items) {
    const service = (await store.services.get(it.serviceId)) ?? (it.serviceId ? await store.services.findOne({ slug: it.serviceId }) : undefined);
    if (!service) notFound(`Service ${it.serviceId}`);
    if (!service.active) validation(`${service.name} is currently unavailable`, { serviceId: ['Service inactive'] });
    const optionIds = (it.optionIds ?? []).filter((o) => service.options.some((x) => x.id === o));
    lines.push({ service, optionIds, quantity: Math.max(1, Math.min(10, Math.floor(it.quantity ?? 1))) });
  }
  return lines;
}

/* ---------------- Creation ---------------- */
export interface CreateBookingInput { customer: Customer; lines: PricedLine[]; address: Address; slotId: string; paymentMethod: PaymentMethod; couponCode?: string | null; instructions?: string; actor: Actor }

/**
 * Creates a booking (PENDING). Pay-after-service bookings are confirmed (and auto-assigned) immediately; prepaid
 * ones stay PENDING until verifyBookingPayment() + confirmBooking(). Counts coupon usage and the customer's bookings.
 */
export async function createBooking(store: AppStore, input: CreateBookingInput): Promise<Booking> {
  const { customer, lines, address, actor } = input;
  const settings = (await store.kv('settings')).booking;
  if (!settings.payAfterServiceEnabled && input.paymentMethod === 'PAY_AFTER_SERVICE') validation('Pay after service is currently disabled', { paymentMethod: ['Not available'] });
  const duration = serviceDuration(lines);
  const { start, end } = await resolveSlot(store, input.slotId, duration);
  const breakdown = await priceLines(store, lines, customer, input.couponCode, true);
  const items: BookingItem[] = lines.map((l) => ({
    serviceId: l.service.id, serviceName: l.service.name, optionNames: l.service.options.filter((o) => l.optionIds.includes(o.id)).map((o) => o.name),
    quantity: l.quantity, unitPrice: l.service.price + l.service.options.filter((o) => l.optionIds.includes(o.id)).reduce((s, o) => s + o.price, 0), durationMinutes: l.service.durationMinutes,
  }));
  const id = uid('bk');
  const now = new Date();
  const freeHours = settings.freeCancellationHours;
  const prepaid = input.paymentMethod !== 'PAY_AFTER_SERVICE';
  const booking: Booking = {
    id, reference: await nextReference(store, 'booking_ref', 'bookings', BOOKING_REF_PREFIX, BOOKING_REF_START), customer: { id: customer.id, name: customer.name, phone: customer.phone, avatarUrl: customer.avatarUrl ?? null }, items,
    address: { ...address }, scheduledStart: iso(start), scheduledEnd: iso(end), status: 'PENDING', paymentStatus: prepaid ? 'PENDING' : 'PAY_AFTER_SERVICE', paymentMethod: input.paymentMethod,
    // The mock derived this from the booking id, which the technician can see; it must be unpredictable.
    breakdown, technician: null, instructions: input.instructions ?? address.instructions, startOtp: String(randomInt(1000, 10000)),
    createdAt: iso(now), updatedAt: iso(now), timeline: [], cancellationReason: null, review: null, commission: null, extraWork: [], photos: { before: [], after: [] },
    invoiceUrl: null, canCancelUntil: iso(addMinutes(start, -freeHours * 60)), canRescheduleUntil: iso(addMinutes(start, -freeHours * 60)),
  };
  booking.commission = computeCommission(breakdown, await commissionRateFor(store, booking), MIN_PLATFORM_FEE);
  addTimeline(booking, 'PENDING', actor);
  store.bookings.add(booking);
  store.checklists.add({ items: DEFAULT_CHECKLIST(lines[0]?.service as Service) }, { id });
  if (breakdown.couponCode && breakdown.discount > 0) await recordCouponUse(store, breakdown.couponCode, customer.id);
  customer.bookingsCount += 1;
  // Pay-after-service bookings are confirmed immediately; prepaid ones confirm on payment verification.
  if (!prepaid) await confirmBooking(store, booking, SYSTEM_ACTOR);
  return booking;
}

/** PENDING -> CONFIRMED with the customer notification, then auto-assignment when enabled. No-op for other statuses. */
export async function confirmBooking(store: AppStore, b: Booking, actor: Actor): Promise<Booking> {
  if (b.status !== 'PENDING') return b;
  await transition(store, b, 'CONFIRMED', actor);
  notify(store, b.customer.id, { title: 'Booking confirmed', body: `${b.reference} · ${b.items[0]?.serviceName ?? ''} on ${dateTimeOf(b.scheduledStart)}`, type: 'BOOKING', link: `/bookings/${b.id}` });
  if ((await store.kv('settings')).booking.autoAssign) await autoAssign(store, b);
  return b;
}

/* ---------------- Payments ---------------- */
/**
 * Records a payment that is already known to be good: cash/UPI collected by the technician, or an amount an
 * admin confirmed. Marks the booking PAID. Online payments must go through verifyBookingPayment(); never call
 * this with a payment id that came from a client.
 */
export function recordPayment(store: AppStore, b: Booking, method: PaymentMethod, gatewayRef: string | null, actor: Actor): Transaction {
  const txn: Transaction = { id: uid('txn'), bookingId: b.id, reference: gatewayRef ?? uid('pay'), customer: { id: b.customer.id, name: b.customer.name }, amount: b.breakdown.total, method, status: 'SUCCESS', gatewayRef, createdAt: new Date().toISOString(), type: 'PAYMENT' };
  store.transactions.add(txn);
  b.paymentStatus = 'PAID';
  addTimeline(b, 'PAYMENT', actor, `${method} payment of ${rupeesOf(b.breakdown.total)} received`);
  return txn;
}

/** Opens a gateway order for the booking total (checkout, or payment retry) and records the PENDING transaction. */
export function createBookingPayment(store: AppStore, gateway: PaymentGateway, b: Booking): Promise<GatewayOrder> {
  return openGatewayPayment(store, gateway, { bookingId: b.id, customer: b.customer, amount: b.breakdown.total, method: b.paymentMethod, receipt: b.reference });
}

/**
 * Verifies the gateway signature for this booking's payment and marks the booking PAID. Throws 422
 * PAYMENT_VERIFICATION_FAILED otherwise. Call confirmBooking() afterwards, as the mock handler did.
 */
export async function verifyBookingPayment(store: AppStore, gateway: PaymentGateway, b: Booking, proof: PaymentProof, actor: Actor = SYSTEM_ACTOR): Promise<Transaction> {
  const txn = await claimGatewayPayment(store, gateway, { bookingId: b.id }, b.breakdown.total, proof);
  await onBookingPaid(store, b, txn, actor);
  return txn;
}

/**
 * A captured gateway payment for this booking (client verify or provider webhook): booking PAID. If the booking
 * was cancelled while the checkout was open (customer, admin or unpaid-expiry) the money is refunded straight
 * away rather than kept. Callers confirm the booking afterwards with confirmBooking().
 */
export async function onBookingPaid(store: AppStore, b: Booking, txn: Transaction, actor: Actor = SYSTEM_ACTOR): Promise<void> {
  b.paymentStatus = 'PAID';
  addTimeline(b, 'PAYMENT', actor, `${txn.method} payment of ${rupeesOf(txn.amount)} received`);
  if (b.status === 'CANCELLED') await refundBooking(store, b, txn.amount, 'Payment received after the booking was cancelled', 'GATEWAY', null, SYSTEM_ACTOR);
}

/* ---------------- Assignment ---------------- */
interface BusyRow { technician_id: string; reference: string; scheduled_start: Date | string; scheduled_end: Date | string }

/** Assigned jobs of other bookings overlapping b's window, newest booking first. Optionally for one technician. */
async function overlappingRows(store: AppStore, b: Booking, technicianId?: string): Promise<BusyRow[]> {
  const params: unknown[] = [b.id, b.scheduledEnd, b.scheduledStart, ...ASSIGNED_STATUSES];
  const marks = ASSIGNED_STATUSES.map((_, i) => `$${i + 4}`).join(', ');
  let extra = 'technician_id IS NOT NULL';
  if (technicianId) { params.push(technicianId); extra = `technician_id = $${params.length}`; }
  return store.sql<BusyRow>(
    `SELECT technician_id, reference, scheduled_start, scheduled_end FROM bookings WHERE id <> $1 AND scheduled_start < $2 AND scheduled_end > $3 AND status IN (${marks}) AND ${extra} ORDER BY seq DESC`,
    params,
  );
}

/** Another assigned job of this technician that overlaps b's window, if any (reference and times only). */
export async function overlappingJob(store: AppStore, tech: Technician, b: Booking): Promise<Pick<Booking, 'reference' | 'scheduledStart' | 'scheduledEnd'> | undefined> {
  const row = (await overlappingRows(store, b, tech.id))[0];
  return row ? { reference: row.reference, scheduledStart: iso(new Date(row.scheduled_start)), scheduledEnd: iso(new Date(row.scheduled_end)) } : undefined;
}

const pickTech = (t: Technician): Booking['technician'] => ({ id: t.id, name: t.name, phone: t.phone, avatarUrl: t.avatarUrl ?? null, rating: t.rating });

/** Removes job requests for a booking that nobody answered yet (reassignment, unassignment, cancellation). */
async function withdrawJobRequests(store: AppStore, bookingId: string): Promise<void> {
  for (const r of await store.jobRequests.find({ bookingId, status: 'OPEN' })) store.jobRequests.remove(r.id);
}

/**
 * Assigns (or reassigns) a technician: booking -> TECHNICIAN_ASSIGNED, technician load +1, a new OPEN job
 * request, and notifications to both sides. 409 for a bad status, an unavailable or busy technician, or a repeat.
 */
export async function assignTechnician(store: AppStore, b: Booking, tech: Technician, actor: Actor, note?: string): Promise<Booking> {
  if (!['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(b.status)) conflict('INVALID_TRANSITION', `Cannot assign a technician to a booking in status ${b.status}`);
  if (tech.kycStatus !== 'APPROVED' || !tech.active) conflict('TECHNICIAN_UNAVAILABLE', `${tech.name} is not an active, KYC-approved technician`);
  const busy = await overlappingJob(store, tech, b);
  if (busy) conflict('TECHNICIAN_BUSY', `${tech.name} already has ${busy.reference} in this slot`, { technicianId: [`Busy ${timeOf(busy.scheduledStart)}–${timeOf(busy.scheduledEnd)}`] });
  const previous = b.technician;
  if (previous && previous.id === tech.id) conflict('ALREADY_ASSIGNED', `${tech.name} is already assigned to ${b.reference}`);
  if (b.status === 'PENDING') await transition(store, b, 'CONFIRMED', actor);
  if (previous) {
    const prevTech = await store.technicians.get(previous.id);
    if (prevTech) prevTech.currentLoad = Math.max(0, prevTech.currentLoad - 1);
    await withdrawJobRequests(store, b.id);
    b.technician = pickTech(tech);
    b.status = 'TECHNICIAN_ASSIGNED';
    addTimeline(b, 'REASSIGNED', actor, note ?? `Reassigned from ${previous.name} to ${tech.name}`);
  } else {
    b.technician = pickTech(tech);
    await transition(store, b, 'TECHNICIAN_ASSIGNED', actor, note ?? `${tech.name} assigned`);
  }
  tech.currentLoad += 1;
  const responseSeconds = (await store.kv('settings')).booking.technicianResponseSeconds;
  const request: JobRequestDoc = {
    id: uid('req'), booking: clone(b), expiresAt: iso(addMinutes(new Date(), Math.max(1, responseSeconds / 60) * 10)), expectedEarnings: b.commission?.technician ?? 0,
    distanceKm: distanceBetween(await store.areas.all(), tech, b), technicianId: tech.id, status: 'OPEN',
  };
  store.jobRequests.add(request);
  notify(store, tech.id, { title: 'New job request', body: `${b.reference} · ${b.items[0]?.serviceName ?? ''} in ${b.address.area}`, type: 'BOOKING', link: `/jobs/${b.id}` });
  notify(store, b.customer.id, { title: 'Technician assigned', body: `${tech.name} will handle your ${b.items[0]?.serviceName ?? 'service'}.`, type: 'BOOKING', link: `/bookings/${b.id}` });
  return b;
}

/** Removes the technician from a TECHNICIAN_ASSIGNED/ACCEPTED booking: back to CONFIRMED, load -1, open requests withdrawn. */
export async function unassignTechnician(store: AppStore, b: Booking, actor: Actor, reason: string): Promise<Booking> {
  if (!b.technician || !['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(b.status)) conflict('INVALID_TRANSITION', `No technician can be removed from a booking in status ${b.status}`);
  const tech = await technicianOf(store, b);
  if (tech) tech.currentLoad = Math.max(0, tech.currentLoad - 1);
  const name = b.technician.name;
  b.technician = null;
  await withdrawJobRequests(store, b.id);
  await transition(store, b, 'CONFIRMED', actor, `${name} unassigned: ${reason}`);
  return b;
}

function distanceBetween(areas: ServiceArea[], tech: Technician, b: Booking): number {
  const sameArea = tech.serviceAreaIds.some((a) => areas.find((x) => x.id === a)?.name === b.address.area);
  return Math.round(((sameArea ? 0.8 : 4) + (hashString(tech.id + b.id) % 60) / 10) * 10) / 10;
}

/** Placeholder distance in km, as in the mock: derived from service areas and a stable hash, not from coordinates. */
export async function fakeDistance(store: AppStore, tech: Technician, b: Booking): Promise<number> {
  return distanceBetween(await store.areas.all(), tech, b);
}

/** Ranked technicians for a booking (top 8) with reasons and conflicts. Reads only; `technician` is the stored document. */
export async function suggestTechnicians(store: AppStore, b: Booking): Promise<TechnicianSuggestion[]> {
  const serviceCategoryIds: (string | undefined)[] = [];
  for (const i of b.items) serviceCategoryIds.push((await store.services.get(i.serviceId))?.categoryId);
  const categoryIds = [...new Set(serviceCategoryIds.filter((x): x is string => !!x))];
  const areas = await store.areas.all();
  const categories = await store.categories.all();
  const areaId = areas.find((a) => a.name === b.address.area || a.pincodes.includes(b.address.pincode))?.id;
  const dayStart = startOfDay(b.scheduledStart);
  const marks = ASSIGNED_STATUSES.map((_, i) => `$${i + 3}`).join(', ');
  const dayRows = await store.sql<{ technician_id: string; n: number | string }>(
    `SELECT technician_id, count(*) AS n FROM bookings WHERE technician_id IS NOT NULL AND scheduled_start >= $1 AND scheduled_start < $2 AND status IN (${marks}) GROUP BY technician_id`,
    [iso(dayStart), iso(addMinutes(dayStart, 24 * 60)), ...ASSIGNED_STATUSES],
  );
  const jobsByTech = new Map(dayRows.map((r) => [r.technician_id, Number(r.n)]));
  const busyByTech = new Map<string, BusyRow>();
  for (const r of await overlappingRows(store, b)) if (!busyByTech.has(r.technician_id)) busyByTech.set(r.technician_id, r);
  const technicians = await store.technicians.find({ kycStatus: 'APPROVED', active: true });
  const out: TechnicianSuggestion[] = technicians.map((t) => {
    const reasons: string[] = [];
    const conflicts: string[] = [];
    let score = 0;
    const catMatch = t.categoryIds.some((c) => categoryIds.includes(c));
    if (catMatch) { score += 40; reasons.push(`Skilled in ${categories.find((c) => c.id === t.categoryIds.find((x) => categoryIds.includes(x)))?.name ?? 'this category'}`); }
    else conflicts.push('Different skill set');
    if (areaId && t.serviceAreaIds.includes(areaId)) { score += 25; reasons.push(`Serves ${b.address.area}`); } else conflicts.push(`Does not usually serve ${b.address.area}`);
    const jobsThatDay = jobsByTech.get(t.id) ?? 0;
    if (jobsThatDay <= 1) { score += 15; reasons.push(jobsThatDay === 0 ? 'No jobs that day' : '1 job that day'); } else { score += Math.max(0, 15 - jobsThatDay * 5); conflicts.push(`${jobsThatDay} jobs already that day`); }
    const busy = busyByTech.get(t.id);
    if (busy) { score -= 50; conflicts.push(`Busy with ${busy.reference} ${timeOf(busy.scheduled_start)}–${timeOf(busy.scheduled_end)}`); }
    const distanceKm = distanceBetween(areas, t, b);
    score += Math.max(0, 15 - distanceKm * 1.5);
    if (distanceKm <= 3) reasons.push(`${distanceKm} km away`);
    if (t.online) { score += 5; reasons.push('Online now'); } else conflicts.push('Offline');
    score += t.rating * 2;
    if (t.rating >= 4.5) reasons.push(`Rated ${t.rating}`);
    return { technician: t, distanceKm, score: Math.round(score), reasons, conflicts };
  });
  return out.sort((a, z) => z.score - a.score).slice(0, 8);
}

async function autoAssign(store: AppStore, b: Booking): Promise<void> {
  const best = (await suggestTechnicians(store, b)).find((s) => s.conflicts.length === 0 || (!s.conflicts.some((c) => c.startsWith('Busy')) && s.reasons.some((r) => r.startsWith('Skilled'))));
  if (!best) return;
  try { await assignTechnician(store, b, best.technician, SYSTEM_ACTOR, `Auto-assigned ${best.technician.name}`); }
  catch (e) { if (!(e instanceof ApiFailure)) throw e; /* a business rule refused it: leave unassigned */ }
}

/* ---------------- Job requests ---------------- */
/** Public shape of a stored job request, carrying the booking as it is now (the stored copy is a snapshot). */
export async function toJobRequest(store: AppStore, doc: JobRequestDoc): Promise<JobRequest> {
  const live = await store.bookings.get(doc.booking.id);
  return { id: doc.id, booking: clone(live ?? doc.booking), expiresAt: doc.expiresAt, expectedEarnings: doc.expectedEarnings, distanceKm: doc.distanceKm ?? null };
}

export const isJobRequestExpired = (doc: Pick<JobRequestDoc, 'expiresAt'>, now = new Date()) => new Date(doc.expiresAt).getTime() <= now.getTime();

/** Requests a technician can still answer: OPEN, not expired, booking still TECHNICIAN_ASSIGNED to them. Newest first, public shape. */
export async function openJobRequestsFor(store: AppStore, technicianId: string): Promise<JobRequest[]> {
  const out: JobRequest[] = [];
  for (const doc of await store.jobRequests.find({ technicianId, status: 'OPEN' })) {
    if (isJobRequestExpired(doc)) continue;
    const b = await store.bookings.get(doc.booking.id);
    if (!b || b.technician?.id !== technicianId || b.status !== 'TECHNICIAN_ASSIGNED') continue;
    out.push(await toJobRequest(store, doc));
  }
  return out;
}

/**
 * The stored OPEN request (by request id or booking id) offered to this technician, if the booking is still theirs.
 * The result is the tracked document: set `status` to 'ACCEPTED' / 'DECLINED' on it when the technician answers.
 */
export async function findOpenJobRequest(store: AppStore, technicianId: string, idOrBookingId: string): Promise<JobRequestDoc | undefined> {
  const byId = await store.jobRequests.get(idOrBookingId);
  const doc = byId && byId.technicianId === technicianId && (byId.status ?? 'OPEN') === 'OPEN' ? byId : await store.jobRequests.findOne({ bookingId: idOrBookingId, technicianId, status: 'OPEN' });
  if (!doc) return undefined;
  const b = await store.bookings.get(doc.booking.id);
  return b && b.technician?.id === technicianId ? doc : undefined;
}

/**
 * Times out a job request: marks it EXPIRED and, when the booking is still waiting on that technician,
 * unassigns them (booking back to CONFIRMED). Returns the booking when it was unassigned.
 */
export async function expireJobRequest(store: AppStore, doc: JobRequestDoc): Promise<Booking | undefined> {
  doc.status = 'EXPIRED';
  const b = await store.bookings.get(doc.booking.id);
  if (!b || b.status !== 'TECHNICIAN_ASSIGNED' || b.technician?.id !== doc.technicianId) return undefined;
  await unassignTechnician(store, b, SYSTEM_ACTOR, REQUEST_TIMEOUT_REASON);
  return b;
}

/* ---------------- Cancellation & refunds ---------------- */
/**
 * Cancels a booking. A customer cancelling after `canCancelUntil` pays the cancellation fee, and cannot cancel at all
 * once the technician is on the way. With `refund`, a PAID booking gets a refund (total minus fee) via refundBooking().
 */
export async function cancelBooking(store: AppStore, b: Booking, actor: Actor, reason: string, opts: { refund: boolean; byCustomer: boolean }): Promise<Booking> {
  if (!CANCELLABLE.includes(b.status)) conflict('INVALID_TRANSITION', `A booking in status ${b.status} cannot be cancelled`);
  const now = Date.now();
  const windowClosed = b.canCancelUntil ? now > new Date(b.canCancelUntil).getTime() : false;
  if (opts.byCustomer && windowClosed && ['ON_THE_WAY', 'ARRIVED'].includes(b.status)) conflict('CANCELLATION_WINDOW_CLOSED', 'The technician is already on the way. Please contact support to cancel.');
  const feePercent = opts.byCustomer && windowClosed ? (await store.kv('settings')).booking.cancellationFeePercent : 0;
  const tech = await technicianOf(store, b);
  if (tech) tech.currentLoad = Math.max(0, tech.currentLoad - 1);
  await withdrawJobRequests(store, b.id);
  b.cancellationReason = reason;
  await transition(store, b, 'CANCELLED', actor, feePercent ? `${reason} (late cancellation, ${feePercent}% fee applies)` : reason);
  if (opts.refund && b.paymentStatus === 'PAID') {
    const fee = Math.round(b.breakdown.total * feePercent / 100);
    await refundBooking(store, b, b.breakdown.total - fee, feePercent ? `Refund after ${feePercent}% cancellation fee` : 'Full refund on cancellation', 'GATEWAY', null, actor);
  }
  notify(store, b.customer.id, { title: 'Booking cancelled', body: `${b.reference} has been cancelled.${opts.refund && b.paymentStatus !== 'PAY_AFTER_SERVICE' ? ' Your refund is being processed.' : ''}`, type: 'BOOKING', link: `/bookings/${b.id}` });
  return b;
}

/**
 * Starts a refund on a COMPLETED or CANCELLED booking with a captured payment: a PENDING REFUND transaction and
 * booking -> REFUND_PENDING. Nothing is sent to the gateway here. The `refund-settlement` job (jobs/booking-jobs.ts)
 * picks up PENDING refunds, calls `gateway.refund` for GATEWAY refunds and then settleRefund().
 *
 * While PENDING, `gatewayRef` of a GATEWAY refund holds the gateway payment id to refund; it is null for MANUAL
 * refunds and when the booking's payment did not go through the gateway (cash), which settle without a gateway call.
 */
export async function refundBooking(store: AppStore, b: Booking, amount: number, reason: string, mode: 'GATEWAY' | 'MANUAL', reference: string | null | undefined, actor: Actor): Promise<Transaction> {
  if (!['COMPLETED', 'CANCELLED'].includes(b.status)) conflict('INVALID_TRANSITION', `Refunds are only possible for completed or cancelled bookings (current: ${b.status})`);
  if (b.paymentStatus !== 'PAID') conflict('NOT_REFUNDABLE', `Booking ${b.reference} has no captured payment to refund (payment status ${b.paymentStatus})`);
  if (!Number.isFinite(amount) || amount <= 0 || amount > b.breakdown.total) validation('Refund amount must be between ₹1 and the paid total', { amount: [`Max refundable ${b.breakdown.total}`] });
  const original = await capturedPayment(store, { bookingId: b.id });
  const txn: Transaction = {
    id: uid('txn'), bookingId: b.id, reference: reference ?? uid('rfnd'), customer: { id: b.customer.id, name: b.customer.name }, amount, method: b.paymentMethod, status: 'PENDING',
    gatewayRef: mode === 'GATEWAY' ? original?.gatewayRef ?? null : null, createdAt: new Date().toISOString(), type: 'REFUND',
  };
  store.transactions.add(txn);
  b.paymentStatus = 'REFUND_PENDING';
  await transition(store, b, 'REFUND_PENDING', actor, `${reason} · ${rupeesOf(amount)} via ${mode === 'GATEWAY' ? 'payment gateway' : 'manual transfer'}`);
  return txn;
}

/**
 * Completes a PENDING refund (what the mock's 4-second timer did): refund SUCCESS, original payment REFUNDED,
 * a REFUND_PENDING booking -> REFUNDED, customer notified. Pass the gateway's refund id when one was issued.
 * Order refunds only flip the refund transaction (cancelOrder already moved the order). No-op unless PENDING.
 */
export async function settleRefund(store: AppStore, txn: Transaction, gatewayRefundId: string | null): Promise<Transaction> {
  if (txn.type !== 'REFUND' || txn.status !== 'PENDING') return txn;
  txn.status = 'SUCCESS';
  txn.gatewayRef = gatewayRefundId;
  if (!txn.bookingId) return txn;
  const original = await capturedPayment(store, { bookingId: txn.bookingId });
  // Only a refund that returns the whole payment marks the payment REFUNDED; a partial refund leaves it SUCCESS so the
  // books still show money was kept. (This transaction is not flushed yet, so it is added to the settled ones by hand.)
  const settledBefore = (await store.transactions.find({ type: 'REFUND', status: 'SUCCESS', bookingId: txn.bookingId })).filter((t) => t.id !== txn.id).reduce((s, t) => s + t.amount, 0);
  const full = !original || settledBefore + txn.amount >= original.amount;
  if (original && full) original.status = 'REFUNDED';
  const b = await store.bookings.get(txn.bookingId);
  if (!b) return txn;
  if (b.status === 'REFUND_PENDING') {
    // The contract has no partial-refund payment status: a partial refund leaves the booking PAID for the remainder.
    b.paymentStatus = full ? 'REFUNDED' : 'PAID';
    await transition(store, b, 'REFUNDED', SYSTEM_ACTOR, full ? 'Refund credited to original payment method' : `Partial refund of ${rupeesOf(txn.amount)} credited to original payment method`);
  }
  notify(store, b.customer.id, { title: 'Refund processed', body: `${rupeesOf(txn.amount)} has been refunded for ${b.reference}.`, type: 'PAYMENT', link: `/bookings/${b.id}` });
  return txn;
}

/* ---------------- Reschedule ---------------- */
/**
 * Moves a booking to another slot. Customers are bound by `canRescheduleUntil` and the reschedule limit. When the
 * assigned technician has another job in the new window the booking drops back to CONFIRMED for reassignment.
 */
export async function rescheduleBooking(store: AppStore, b: Booking, slotId: string, actor: Actor, reason?: string, opts: { byCustomer?: boolean } = {}): Promise<Booking> {
  if (!['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED'].includes(b.status)) conflict('INVALID_TRANSITION', `A booking in status ${b.status} cannot be rescheduled`);
  if (opts.byCustomer && b.canRescheduleUntil && Date.now() > new Date(b.canRescheduleUntil).getTime()) conflict('RESCHEDULE_WINDOW_CLOSED', 'Rescheduling is only possible up to 2 hours before the slot. Please contact support.');
  const settings = (await store.kv('settings')).booking;
  const rescheduled = b.timeline.filter((e) => e.status === 'NOTE' && e.title === 'Rescheduled').length;
  if (opts.byCustomer && rescheduled >= settings.rescheduleLimit) conflict('RESCHEDULE_LIMIT', `This booking has already been rescheduled ${rescheduled} time(s)`);
  const duration = b.items.reduce((s, i) => s + i.durationMinutes * i.quantity, 0) || 60;
  const { start, end } = await resolveSlot(store, slotId, duration);
  const tech = await technicianOf(store, b);
  const old = b.scheduledStart;
  b.scheduledStart = iso(start); b.scheduledEnd = iso(end);
  if (tech && (await overlappingJob(store, tech, b))) {
    // technician can't make the new slot: drop back to CONFIRMED and let ops reassign
    tech.currentLoad = Math.max(0, tech.currentLoad - 1);
    b.technician = null;
    b.status = 'CONFIRMED';
    await withdrawJobRequests(store, b.id);
    addTimeline(b, 'CONFIRMED', SYSTEM_ACTOR, `${tech.name} unavailable at the new time; awaiting reassignment`);
  }
  const freeHours = settings.freeCancellationHours;
  b.canCancelUntil = iso(addMinutes(start, -freeHours * 60)); b.canRescheduleUntil = iso(addMinutes(start, -freeHours * 60));
  addTimeline(b, 'NOTE', actor, `${reason ? `${reason}. ` : ''}Moved from ${dateTimeOf(old)} to ${dateTimeOf(start)}`, 'Rescheduled');
  return b;
}

/* ---------------- Reviews ---------------- */
/** Adds the customer's review to a COMPLETED booking and folds the rating into the technician's and services' averages. */
export async function addReview(store: AppStore, b: Booking, rating: number, comment: string | undefined): Promise<Review> {
  if (b.status !== 'COMPLETED') conflict('INVALID_TRANSITION', 'You can only review a completed booking');
  if (b.review) conflict('ALREADY_REVIEWED', 'This booking has already been reviewed');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) validation('Rating must be between 1 and 5', { rating: ['1 to 5'] });
  const review: Review = { id: uid('rev'), bookingId: b.id, rating, comment: comment?.trim() || undefined, createdAt: new Date().toISOString(), customerName: b.customer.name, technicianName: b.technician?.name, serviceName: b.items[0]?.serviceName, flagged: false, reply: null };
  b.review = clone(review);
  store.reviews.add(review);
  const tech = await technicianOf(store, b);
  if (tech) { tech.rating = Math.round(((tech.rating * tech.ratingCount + rating) / (tech.ratingCount + 1)) * 10) / 10; tech.ratingCount += 1; }
  for (const it of b.items) { const s = await store.services.get(it.serviceId); if (s) { s.rating = Math.round(((s.rating * s.ratingCount + rating) / (s.ratingCount + 1)) * 10) / 10; s.ratingCount += 1; } }
  return review;
}
