import type { Address, Booking, BookingItem, BookingStatus, BookingTimelineEvent, ChecklistItem, Customer, JobRequest, LedgerEntry, PaymentMethod, Payout, PayoutStatus, Review, Service, Technician, Transaction } from '../../types';
import { computeBreakdown, computeCommission, serviceDuration, type PricedLine } from '../domain/pricing';
import { addDays, addMinutes, iso, startOfDay, type Rng } from '../util';

export interface BookingSeed {
  bookings: Booking[]; reviews: Review[]; transactions: Transaction[]; ledger: Record<string, LedgerEntry[]>;
  payouts: Payout[]; checklists: Record<string, ChecklistItem[]>; jobRequests: JobRequest[];
}

const PAST_STATUS: readonly (readonly [BookingStatus, number])[] = [['COMPLETED', 72], ['CANCELLED', 14], ['REFUNDED', 6], ['REFUND_PENDING', 3], ['PENDING', 2], ['CONFIRMED', 3]];
const TODAY_STATUS: readonly (readonly [BookingStatus, number])[] = [['COMPLETED', 3], ['IN_PROGRESS', 2], ['ARRIVED', 1], ['ON_THE_WAY', 2], ['TECHNICIAN_ACCEPTED', 2], ['TECHNICIAN_ASSIGNED', 1], ['CONFIRMED', 2], ['PENDING', 1]];
const FUTURE_STATUS: readonly (readonly [BookingStatus, number])[] = [['PENDING', 3], ['CONFIRMED', 4], ['TECHNICIAN_ASSIGNED', 3], ['TECHNICIAN_ACCEPTED', 4]];
const METHODS: readonly (readonly [PaymentMethod, number])[] = [['UPI', 50], ['CARD', 20], ['NETBANKING', 8], ['WALLET', 7], ['PAY_AFTER_SERVICE', 15]];
const CANCEL_REASONS = ['Change of plans', 'Found another provider', 'Booked by mistake', 'Technician delayed', 'Issue resolved on its own', 'Price too high'];
const REVIEW_TEXT: Record<number, string[]> = {
  5: ['Excellent service, very professional and on time.', 'Technician explained everything clearly and cleaned up after the job.', 'Quick, neat and polite. Will book again.', 'AC is cooling like new. Great job!', 'Super smooth booking and the work was spotless.'],
  4: ['Good work, arrived a little late.', 'Job done well, slightly pricey.', 'Professional technician, minor delay in arrival.', 'Satisfied with the service.'],
  3: ['Work was okay but took longer than expected.', 'Average experience. Had to follow up once.'],
  2: ['Technician rescheduled twice.', 'Problem came back after two days.'],
  1: ['Very disappointed, the issue was not fixed.'],
};
const CHAIN: BookingStatus[] = ['PENDING', 'CONFIRMED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'];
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

export function seedBookings(rng: Rng, now: Date, deps: { customers: Customer[]; addresses: Record<string, Address[]>; services: Service[]; technicians: Technician[]; commissionRate: number }): BookingSeed {
  const { customers, addresses, services, technicians } = deps;
  const activeServices = services.filter((s) => s.active);
  const approvedTechs = technicians.filter((t) => t.kycStatus === 'APPROVED' && t.active);
  const bookings: Booking[] = [];
  const reviews: Review[] = [];
  const transactions: Transaction[] = [];
  const checklists: Record<string, ChecklistItem[]> = {};
  const jobRequests: JobRequest[] = [];

  type Plan = { dayOffset: number; status: BookingStatus };
  const plans: Plan[] = [];
  for (let i = 0; i < 120; i++) plans.push({ dayOffset: -rng.int(1, 60), status: rng.weighted(PAST_STATUS) });
  for (let i = 0; i < 12; i++) plans.push({ dayOffset: 0, status: rng.weighted(TODAY_STATUS) });
  for (let i = 0; i < 18; i++) plans.push({ dayOffset: rng.int(1, 7), status: rng.weighted(FUTURE_STATUS) });

  const day0 = startOfDay(now);
  const nowHour = now.getHours();

  plans.forEach((plan, idx) => {
    // Demo customer gets a healthy share of bookings so the customer app has history.
    const customer = idx % 6 === 0 ? (customers[0] as Customer) : rng.pick(customers.filter((c) => c.status === 'ACTIVE'));
    const address = rng.pick(addresses[customer.id] ?? []);
    const primary = rng.pick(activeServices);
    const lines: PricedLine[] = [{ service: primary, optionIds: rng.chance(0.3) ? primary.options.slice(0, 1).map((o) => o.id) : [], quantity: primary.id === 'svc_sofa_cleaning' ? rng.int(3, 5) : 1 }];
    if (rng.chance(0.2)) {
      const extra = rng.pick(activeServices.filter((s) => s.categoryId === primary.categoryId && s.id !== primary.id));
      if (extra) lines.push({ service: extra, optionIds: [], quantity: 1 });
    }
    // Slot hour: for today, keep statuses coherent with the clock.
    let hour: number;
    if (plan.dayOffset === 0) {
      const done = ['COMPLETED', 'IN_PROGRESS', 'ARRIVED', 'ON_THE_WAY'].includes(plan.status);
      hour = done ? Math.max(8, Math.min(nowHour - (plan.status === 'COMPLETED' ? rng.int(2, 4) : 0), 19)) : Math.min(19, Math.max(nowHour + 1, 8 + rng.int(0, 3)));
    } else hour = rng.int(8, 19);
    const scheduledStart = addMinutes(addDays(day0, plan.dayOffset), hour * 60);
    const duration = serviceDuration(lines);
    const scheduledEnd = addMinutes(scheduledStart, duration);
    const createdAt = addMinutes(scheduledStart, -rng.int(3 * 60, 5 * 24 * 60));
    const paymentMethod = rng.weighted(METHODS);
    const prepaid = paymentMethod !== 'PAY_AFTER_SERVICE';
    const breakdown = computeBreakdown({ lines, discount: rng.chance(0.25) ? 10000 : 0, couponCode: undefined });
    if (breakdown.discount) breakdown.couponCode = 'FIXIT100';
    const commission = computeCommission(breakdown, deps.commissionRate, 4900);

    const needsTech = CHAIN.indexOf(plan.status) >= CHAIN.indexOf('TECHNICIAN_ASSIGNED') || ['REFUNDED', 'REFUND_PENDING'].includes(plan.status) || (plan.status === 'CANCELLED' && rng.chance(0.5));
    let tech: Technician | undefined;
    if (needsTech) {
      const matching = approvedTechs.filter((t) => t.categoryIds.includes(primary.categoryId));
      const pool = matching.length ? matching : approvedTechs;
      // Demo technician gets a good share of jobs.
      tech = idx % 5 === 0 && (approvedTechs[0] as Technician).categoryIds.includes(primary.categoryId) ? approvedTechs[0] : rng.pick(pool);
    }

    const items: BookingItem[] = lines.map((l) => ({
      serviceId: l.service.id, serviceName: l.service.name, optionNames: l.service.options.filter((o) => l.optionIds.includes(o.id)).map((o) => o.name),
      quantity: l.quantity, unitPrice: breakdownUnit(l), durationMinutes: l.service.durationMinutes,
    }));

    // Timeline
    const timeline: BookingTimelineEvent[] = [];
    const actorCustomer = { type: 'CUSTOMER' as const, name: customer.name };
    const actorSystem = { type: 'SYSTEM' as const, name: 'FixiT' };
    const actorTech = { type: 'TECHNICIAN' as const, name: tech?.name ?? 'Technician' };
    const actorAdmin = { type: 'ADMIN' as const, name: 'Kiran Hegde' };
    const terminal = plan.status;
    const reached = ['CANCELLED', 'REFUND_PENDING', 'REFUNDED'].includes(terminal)
      ? CHAIN.slice(0, terminal === 'CANCELLED' ? rng.int(1, needsTech ? 4 : 2) : 8)
      : CHAIN.slice(0, CHAIN.indexOf(terminal) + 1);
    const stepTimes: Record<string, Date> = {
      PENDING: createdAt, CONFIRMED: addMinutes(createdAt, rng.int(2, 30)),
      TECHNICIAN_ASSIGNED: addMinutes(createdAt, rng.int(35, 180)), TECHNICIAN_ACCEPTED: addMinutes(createdAt, rng.int(181, 240)),
      ON_THE_WAY: addMinutes(scheduledStart, -rng.int(20, 45)), ARRIVED: addMinutes(scheduledStart, rng.int(-5, 12)),
      IN_PROGRESS: addMinutes(scheduledStart, rng.int(13, 20)), COMPLETED: addMinutes(scheduledStart, duration + rng.int(-10, 25)),
    };
    let evt = 0;
    const push = (status: BookingTimelineEvent['status'], at: Date, actor: BookingTimelineEvent['actor'], note?: string) =>
      timeline.push({ id: `${idx}_ev${++evt}`, status, title: status === 'NOTE' ? 'Note added' : status === 'PAYMENT' ? 'Payment received' : status === 'REASSIGNED' ? 'Technician reassigned' : STATUS_TITLES[status], note, at: iso(at), actor });
    for (const s of reached) {
      const at = stepTimes[s] ?? createdAt;
      const actor = s === 'PENDING' ? actorCustomer : s === 'CONFIRMED' || s === 'TECHNICIAN_ASSIGNED' ? (rng.chance(0.7) ? actorSystem : actorAdmin) : actorTech;
      push(s, at, actor, s === 'TECHNICIAN_ASSIGNED' && tech ? `${tech.name} assigned` : undefined);
      if (s === 'PENDING' && prepaid) push('PAYMENT', addMinutes(createdAt, 1), actorSystem, `${paymentMethod} payment of ₹${(breakdown.total / 100).toFixed(0)} received`);
    }
    let cancellationReason: string | null = null;
    const lastReached = reached[reached.length - 1] ?? 'PENDING';
    if (terminal === 'CANCELLED' || terminal === 'REFUND_PENDING' || terminal === 'REFUNDED') {
      const cancelAt = terminal === 'CANCELLED' ? addMinutes(stepTimes[lastReached] ?? createdAt, rng.int(10, 600)) : addMinutes(stepTimes.COMPLETED ?? scheduledEnd, rng.int(60, 2000));
      if (terminal === 'CANCELLED') { cancellationReason = rng.pick(CANCEL_REASONS); push('CANCELLED', cancelAt, rng.chance(0.8) ? actorCustomer : actorAdmin, cancellationReason); }
      if (terminal !== 'CANCELLED' || (prepaid && rng.chance(0.6))) {
        push('REFUND_PENDING', addMinutes(cancelAt, 5), actorSystem, terminal === 'CANCELLED' ? 'Refund initiated to original payment method' : 'Refund approved by support after complaint');
        if (terminal === 'REFUNDED') push('REFUNDED', addMinutes(cancelAt, rng.int(60, 3000)), actorSystem, 'Refund credited');
      }
    }
    const lastEvent = timeline[timeline.length - 1];
    const updatedAt = lastEvent ? lastEvent.at : iso(createdAt);

    // Final status for a CANCELLED prepaid booking that got refunded stays CANCELLED in the plan; keep plan status.
    const status: BookingStatus = terminal;
    let paymentStatus: Booking['paymentStatus'];
    if (status === 'REFUNDED') paymentStatus = 'REFUNDED';
    else if (status === 'REFUND_PENDING') paymentStatus = 'REFUND_PENDING';
    else if (status === 'CANCELLED') paymentStatus = prepaid ? (timeline.some((e) => e.status === 'REFUND_PENDING') ? 'REFUNDED' : 'PAID') : 'PAY_AFTER_SERVICE';
    else if (status === 'COMPLETED') paymentStatus = 'PAID';
    else paymentStatus = prepaid ? 'PAID' : 'PAY_AFTER_SERVICE';
    const id = `bk_${String(idx + 1).padStart(4, '0')}`;
    const freeHours = 2;
    const booking: Booking = {
      id, reference: '', customer: { id: customer.id, name: customer.name, phone: customer.phone, avatarUrl: customer.avatarUrl ?? null }, items,
      address, scheduledStart: iso(scheduledStart), scheduledEnd: iso(scheduledEnd), status, paymentStatus, paymentMethod, breakdown,
      technician: tech ? { id: tech.id, name: tech.name, phone: tech.phone, avatarUrl: tech.avatarUrl ?? null, rating: tech.rating } : null,
      instructions: address.instructions, startOtp: String(1000 + ((idx * 7919) % 9000)), createdAt: iso(createdAt), updatedAt, timeline,
      cancellationReason, review: null, commission, extraWork: [], photos: { before: [], after: [] },
      invoiceUrl: status === 'COMPLETED' ? `https://mock.fixit.in/invoices/${id}.pdf` : null,
      canCancelUntil: iso(addMinutes(scheduledStart, -freeHours * 60)), canRescheduleUntil: iso(addMinutes(scheduledStart, -freeHours * 60)),
    };
    if (status === 'COMPLETED' && rng.chance(0.5)) booking.photos = { before: [`https://picsum.photos/seed/${id}-before/480/360`], after: [`https://picsum.photos/seed/${id}-after/480/360`] };
    if (status === 'COMPLETED' && rng.chance(0.15)) { const amt = rng.pick([15000, 25000, 40000]); booking.extraWork = [{ label: rng.pick(['Capacitor replacement', 'Extra piping 2 m', 'Replacement tap cartridge', 'Additional wall patch']), amount: amt, approvedByCustomer: true }]; }
    if (['IN_PROGRESS'].includes(status) && rng.chance(0.5)) booking.extraWork = [{ label: 'Gas top-up 300 g', amount: 60000, approvedByCustomer: false }];
    bookings.push(booking);
    checklists[id] = DEFAULT_CHECKLIST(primary).map((c, i) => ({ ...c, done: CHAIN.indexOf(status) >= CHAIN.indexOf('IN_PROGRESS') ? (status === 'COMPLETED' || i < 3) : false }));

    // Transactions
    if (prepaid) {
      transactions.push({ id: `txn_${id}_p`, bookingId: id, reference: `pay_${hex(rng, 14)}`, customer: { id: customer.id, name: customer.name }, amount: breakdown.total, method: paymentMethod, status: paymentStatus === 'REFUNDED' ? 'REFUNDED' : 'SUCCESS', gatewayRef: `order_${hex(rng, 14)}`, createdAt: iso(addMinutes(createdAt, 1)), type: 'PAYMENT' });
      if (rng.chance(0.08)) transactions.push({ id: `txn_${id}_f`, bookingId: id, reference: `pay_${hex(rng, 14)}`, customer: { id: customer.id, name: customer.name }, amount: breakdown.total, method: paymentMethod, status: 'FAILED', gatewayRef: null, createdAt: iso(addMinutes(createdAt, -2)), type: 'PAYMENT' });
    } else if (status === 'COMPLETED') {
      transactions.push({ id: `txn_${id}_p`, bookingId: id, reference: `cash_${hex(rng, 10)}`, customer: { id: customer.id, name: customer.name }, amount: breakdown.total, method: 'PAY_AFTER_SERVICE', status: 'SUCCESS', gatewayRef: null, createdAt: iso(stepTimes.COMPLETED ?? scheduledEnd), type: 'PAYMENT' });
    }
    if (paymentStatus === 'REFUNDED' || paymentStatus === 'REFUND_PENDING') {
      const refundEvt = timeline.find((e) => e.status === 'REFUND_PENDING');
      transactions.push({ id: `txn_${id}_r`, bookingId: id, reference: `rfnd_${hex(rng, 14)}`, customer: { id: customer.id, name: customer.name }, amount: breakdown.total, method: paymentMethod, status: paymentStatus === 'REFUNDED' ? 'SUCCESS' : 'PENDING', gatewayRef: `rfnd_${hex(rng, 10)}`, createdAt: refundEvt?.at ?? updatedAt, type: 'REFUND' });
    }

    // Reviews
    if (status === 'COMPLETED' && rng.chance(0.7) && tech) {
      const rating = rng.weighted([[5, 55], [4, 28], [3, 10], [2, 5], [1, 2]] as const);
      const review: Review = {
        id: `rev_${id}`, bookingId: id, rating, comment: rng.chance(0.85) ? rng.pick(REVIEW_TEXT[rating] ?? []) : undefined,
        createdAt: iso(addMinutes(stepTimes.COMPLETED ?? scheduledEnd, rng.int(30, 2000))), customerName: customer.name, technicianName: tech.name, serviceName: primary.name,
        flagged: rating <= 2 && rng.chance(0.5), reply: rating <= 3 && rng.chance(0.5) ? 'We are sorry about the experience. Our team has reached out to make this right.' : null,
      };
      reviews.push(review);
      booking.review = review;
    }

    // Job requests for TECHNICIAN_ASSIGNED bookings (awaiting acceptance).
    if (status === 'TECHNICIAN_ASSIGNED' && tech) {
      jobRequests.push({ id: `req_${id}`, booking, expiresAt: iso(addMinutes(now, 45)), expectedEarnings: commission.technician, distanceKm: Math.round((1 + rng.next() * 9) * 10) / 10 });
    }

    // Aggregates
    customer.bookingsCount += 1;
    if (status === 'COMPLETED') customer.totalSpent += breakdown.total;
    if (tech && status === 'COMPLETED' && scheduledStart.getMonth() === now.getMonth()) tech.jobsThisMonth += 1;
    if (tech && ['TECHNICIAN_ASSIGNED', 'TECHNICIAN_ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'].includes(status)) tech.currentLoad += 1;
  });

  // References in creation order.
  bookings.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  bookings.forEach((b, i) => { b.reference = `FX-${2001 + i}`; });
  transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  bookings.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const { ledger, payouts } = seedLedgers(rng, now, bookings, technicians);
  return { bookings, reviews, transactions, ledger, payouts, checklists, jobRequests };
}

function breakdownUnit(l: PricedLine) {
  return l.service.price + l.service.options.filter((o) => l.optionIds.includes(o.id)).reduce((s, o) => s + o.price, 0);
}
function hex(rng: Rng, n: number) { let s = ''; for (let i = 0; i < n; i++) s += rng.int(0, 15).toString(16); return s; }

/* ---------------- Ledger & payouts ---------------- */
function seedLedgers(rng: Rng, now: Date, bookings: Booking[], technicians: Technician[]) {
  const ledger: Record<string, LedgerEntry[]> = {};
  const payouts: Payout[] = [];
  const PAYOUT_PLAN: readonly (readonly [PayoutStatus, number])[] = [['PAID', 50], ['PENDING', 22], ['APPROVED', 14], ['PROCESSING', 7], ['REJECTED', 7]];
  let payoutIdx = 0;
  for (const tech of technicians) {
    const entries: LedgerEntry[] = [];
    const completed = bookings.filter((b) => b.technician?.id === tech.id && b.status === 'COMPLETED' && b.commission).sort((a, b) => a.scheduledEnd.localeCompare(b.scheduledEnd));
    let balance = 0;
    let n = 0;
    const push = (e: Omit<LedgerEntry, 'id' | 'balanceAfter'>) => { balance += e.amount; entries.push({ ...e, id: `led_${tech.id}_${++n}`, balanceAfter: balance }); };
    for (const b of completed) {
      const c = b.commission as NonNullable<Booking['commission']>;
      const gross = c.platform + c.technician;
      push({ at: b.scheduledEnd, type: 'CREDIT', description: `Job ${b.reference} · ${b.items[0]?.serviceName ?? 'Service'}`, amount: gross, bookingId: b.id });
      push({ at: b.scheduledEnd, type: 'COMMISSION', description: `Platform commission ${c.ratePercent}% · ${b.reference}`, amount: -c.platform, bookingId: b.id });
      if (rng.chance(0.06)) push({ at: addMinutes(b.scheduledEnd, 60).toISOString(), type: 'INCENTIVE', description: 'Weekend peak incentive', amount: 15000, bookingId: b.id });
    }
    if (entries.length && rng.chance(0.2)) push({ at: iso(addDays(now, -rng.int(5, 40))), type: 'ADJUSTMENT', description: 'Adjustment: customer goodwill credit shared', amount: -5000 });

    // Payouts: carve from historical balance.
    if (tech.kycStatus === 'APPROVED' || tech.kycStatus === 'SUSPENDED') {
      const count = balance > 150000 ? 2 : balance > 60000 ? 1 : 0;
      for (let k = 0; k < count; k++) {
        const status = payoutIdx < 6 ? 'PENDING' : rng.weighted(PAYOUT_PLAN); // guarantee a handful of PENDING payouts for the admin flow
        const amount = Math.max(50000, Math.round((balance * (k === 0 ? 0.4 : 0.25)) / 100) * 100);
        const requestedAt = addDays(now, -rng.int(status === 'PAID' ? 10 : 1, status === 'PAID' ? 50 : 8));
        const payout: Payout = {
          id: `po_${String(++payoutIdx).padStart(3, '0')}`, technician: { id: tech.id, name: tech.name, phone: tech.phone, avatarUrl: tech.avatarUrl ?? null },
          amount, status, requestedAt: iso(requestedAt), processedAt: status === 'PAID' || status === 'REJECTED' ? iso(addDays(requestedAt, rng.int(1, 3))) : null,
          reference: status === 'PAID' ? `UTR${rng.int(100000000000, 999999999999)}` : null,
          reason: status === 'REJECTED' ? 'Bank account verification pending' : null, bankMasked: tech.bank?.accountNumberMasked ?? 'XXXX0000',
        };
        payouts.push(payout);
        if (status === 'PAID') push({ at: payout.processedAt as string, type: 'PAYOUT', description: `Payout ${payout.reference}`, amount: -amount });
      }
    }
    entries.sort((a, b) => a.at.localeCompare(b.at));
    // Recompute running balance after sorting.
    let run = 0;
    for (const e of entries) { run += e.amount; e.balanceAfter = run; }
    ledger[tech.id] = entries;
  }
  payouts.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  return { ledger, payouts };
}
