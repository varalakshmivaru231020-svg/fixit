import type { AdminUser, AppSettings, AuditLog, Booking, Complaint, Customer, Notification, Order, SupportTicket, Technician } from '../../types';
import { addDays, addMinutes, iso, type Rng } from '../util';

export function seedSettings(): AppSettings {
  return {
    business: { name: 'FixiT Home Services', supportEmail: 'support@fixit.in', supportPhone: '+91 80 4567 8900', address: '2nd Floor, 12/1 Lalbagh Fort Road, Sudhama Nagar, Bengaluru 560027', gstin: '29ABCDE1234F1Z5', currency: 'INR', timezone: 'Asia/Kolkata' },
    booking: { slotDurationMinutes: 60, operatingHours: { start: '08:00', end: '20:00' }, maxDaysAhead: 14, freeCancellationHours: 2, cancellationFeePercent: 20, rescheduleLimit: 1, technicianResponseSeconds: 45, autoAssign: true, payAfterServiceEnabled: true },
    taxes: { defaultRatePercent: 18, inclusive: false },
    commission: { defaultRatePercent: 20, payoutMode: 'MANUAL', minPayout: 50000, payoutDay: 'MONDAY' },
    integrations: { paymentGateway: 'RAZORPAY', smsProvider: 'MSG91', mapsEnabled: true, pushEnabled: true },
    notificationTemplates: [
      { key: 'booking_confirmed', label: 'Booking confirmed', channels: ['PUSH', 'SMS'], enabled: true },
      { key: 'technician_assigned', label: 'Technician assigned', channels: ['PUSH', 'SMS'], enabled: true },
      { key: 'technician_on_the_way', label: 'Technician on the way', channels: ['PUSH'], enabled: true },
      { key: 'start_otp', label: 'Service start OTP', channels: ['SMS'], enabled: true },
      { key: 'booking_completed', label: 'Service completed & invoice', channels: ['PUSH', 'EMAIL'], enabled: true },
      { key: 'payment_receipt', label: 'Payment receipt', channels: ['EMAIL'], enabled: true },
      { key: 'refund_processed', label: 'Refund processed', channels: ['PUSH', 'SMS', 'EMAIL'], enabled: true },
      { key: 'order_shipped', label: 'Order shipped', channels: ['PUSH', 'SMS'], enabled: true },
      { key: 'promo', label: 'Promotional offers', channels: ['PUSH'], enabled: false },
    ],
    legal: { termsUrl: 'https://fixit.in/terms', privacyUrl: 'https://fixit.in/privacy', refundPolicy: 'Full refund for cancellations made at least 2 hours before the slot. Later cancellations attract a 20% fee. Refunds reach the original payment method within 5 to 7 working days.' },
  };
}

export function seedNotifications(rng: Rng, now: Date, deps: { customers: Customer[]; technicians: Technician[]; bookings: Booking[]; orders: Order[] }): Record<string, Notification[]> {
  const out: Record<string, Notification[]> = {};
  const add = (userId: string, n: Omit<Notification, 'id'>) => { (out[userId] ??= []).push({ id: `ntf_${userId}_${(out[userId]?.length ?? 0) + 1}`, ...n }); };
  for (const c of deps.customers) {
    const mine = deps.bookings.filter((b) => b.customer.id === c.id).slice(0, 6);
    for (const b of mine) {
      const svc = b.items[0]?.serviceName ?? 'service';
      if (b.technician) add(c.id, { title: 'Technician assigned', body: `${b.technician.name} will handle your ${svc} on ${new Date(b.scheduledStart).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`, type: 'BOOKING', read: rng.chance(0.6), createdAt: b.updatedAt, link: `/bookings/${b.id}` });
      if (b.status === 'COMPLETED') add(c.id, { title: 'How was your service?', body: `Rate your ${svc} by ${b.technician?.name ?? 'our technician'}.`, type: 'BOOKING', read: rng.chance(0.5), createdAt: b.updatedAt, link: `/bookings/${b.id}` });
      if (b.paymentStatus === 'REFUNDED') add(c.id, { title: 'Refund processed', body: `₹${(b.breakdown.total / 100).toFixed(0)} has been refunded for ${b.reference}.`, type: 'PAYMENT', read: true, createdAt: b.updatedAt, link: `/bookings/${b.id}` });
    }
    const myOrders = deps.orders.filter((o) => o.customer.id === c.id).slice(0, 2);
    for (const o of myOrders) if (o.trackingRef) add(c.id, { title: 'Order shipped', body: `Your order ${o.reference} is on its way. Tracking ${o.trackingRef}.`, type: 'ORDER', read: rng.chance(0.5), createdAt: o.timeline[o.timeline.length - 1]?.at ?? o.createdAt, link: `/shop/orders/${o.id}` });
    if (rng.chance(0.5)) add(c.id, { title: '₹100 off your next booking', body: 'Use FIXIT100 on your first booking. Valid for a limited time.', type: 'PROMO', read: false, createdAt: iso(addDays(now, -rng.int(1, 10))), link: '/services' });
  }
  for (const t of deps.technicians) {
    const jobs = deps.bookings.filter((b) => b.technician?.id === t.id).slice(0, 4);
    for (const b of jobs) add(t.id, { title: b.status === 'TECHNICIAN_ASSIGNED' ? 'New job request' : 'Job update', body: `${b.reference} · ${b.items[0]?.serviceName ?? ''} in ${b.address.area}`, type: 'BOOKING', read: b.status !== 'TECHNICIAN_ASSIGNED', createdAt: b.updatedAt, link: `/jobs/${b.id}` });
    if (t.kycStatus === 'APPROVED') add(t.id, { title: 'Weekly payout processed', body: 'Your payout for last week has been transferred to your bank account.', type: 'PAYMENT', read: rng.chance(0.7), createdAt: iso(addDays(now, -rng.int(1, 7))) });
    if (t.kycStatus === 'REJECTED') add(t.id, { title: 'KYC rejected', body: t.rejectionReason ?? 'Please re-upload your documents.', type: 'SYSTEM', read: false, createdAt: iso(addDays(now, -2)) });
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out;
}

export function seedTickets(rng: Rng, now: Date, deps: { customers: Customer[]; bookings: Booking[]; orders: Order[] }): SupportTicket[] {
  const subjects: [string, SupportTicket['priority']][] = [['Technician did not arrive on time', 'HIGH'], ['Invoice amount does not match quote', 'MEDIUM'], ['Need GST invoice', 'LOW'], ['Refund not received yet', 'HIGH'], ['AC still not cooling after service', 'HIGH'], ['Change address on upcoming booking', 'MEDIUM'], ['Damaged product received', 'MEDIUM'], ['Unable to apply coupon', 'LOW'], ['Technician asked for extra cash', 'HIGH'], ['Reschedule request', 'LOW'], ['Warranty claim for tap repair', 'MEDIUM'], ['Account deletion request', 'LOW']];
  const statuses: SupportTicket['status'][] = ['OPEN', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'RESOLVED', 'CLOSED'];
  return subjects.map(([subject, priority], i) => {
    const customer = i % 3 === 0 ? (deps.customers[0] as Customer) : rng.pick(deps.customers);
    const booking = rng.pick(deps.bookings.filter((b) => b.customer.id === customer.id).concat(deps.bookings.slice(0, 3)));
    const createdAt = addDays(now, -rng.int(0, 20));
    const status = statuses[i % statuses.length] as SupportTicket['status'];
    const messages: SupportTicket['messages'] = [{ id: `tm_${i}_1`, from: 'CUSTOMER', body: `${subject}. Booking ${booking.reference}. Please help.`, at: iso(createdAt) }];
    if (status !== 'OPEN') messages.push({ id: `tm_${i}_2`, from: 'AGENT', body: 'Thanks for reaching out. We are looking into this and will update you within 24 hours.', at: iso(addMinutes(createdAt, rng.int(10, 240))) });
    if (status === 'RESOLVED' || status === 'CLOSED') messages.push({ id: `tm_${i}_3`, from: 'AGENT', body: 'This has been resolved. Please let us know if you need anything else.', at: iso(addMinutes(createdAt, rng.int(300, 2000))) });
    return {
      id: `tkt_${String(i + 1).padStart(3, '0')}`, subject, bookingId: subject.includes('product') ? undefined : booking.id, orderId: subject.includes('product') ? deps.orders[0]?.id : undefined,
      status, priority, customer: { id: customer.id, name: customer.name }, createdAt: iso(createdAt), updatedAt: messages[messages.length - 1]?.at ?? iso(createdAt), messages,
    };
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function seedComplaints(rng: Rng, deps: { bookings: Booking[] }): Complaint[] {
  const reasons: [string, string][] = [['Late arrival', 'Technician arrived 90 minutes after the slot without informing.'], ['Unprofessional behaviour', 'Technician was on the phone throughout and left a mess.'], ['Issue not resolved', 'The leak reappeared the next morning.'], ['Overcharging', 'Was asked to pay ₹500 extra in cash for "parts" without a bill.'], ['Damage to property', 'Wall paint got scratched while mounting the AC.'], ['No-show', 'Technician never arrived and did not pick up calls.']];
  const statuses: Complaint['status'][] = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED', 'OPEN', 'RESOLVED'];
  const candidates = deps.bookings.filter((b) => b.technician && ['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(b.status));
  return reasons.map(([reason, description], i) => {
    const b = candidates[i * 3] ?? (candidates[0] as Booking);
    const status = statuses[i] as Complaint['status'];
    return {
      id: `cmp_${String(i + 1).padStart(3, '0')}`, bookingId: b.id, customer: { id: b.customer.id, name: b.customer.name },
      technician: b.technician ? { id: b.technician.id, name: b.technician.name } : null, reason, description, status,
      createdAt: iso(addMinutes(b.updatedAt, rng.int(30, 1500))),
      resolution: status === 'RESOLVED' ? 'Partial refund of ₹200 issued and technician counselled.' : status === 'DISMISSED' ? 'Technician GPS log shows on-time arrival.' : null,
    };
  });
}

export function seedAuditLogs(rng: Rng, now: Date, deps: { admins: AdminUser[]; bookings: Booking[]; technicians: Technician[] }): AuditLog[] {
  const templates: [string, string, (rng: Rng) => { id: string; summary: string }][] = [
    ['booking.assign', 'Booking', (r) => { const b = r.pick(deps.bookings); return { id: b.id, summary: `Assigned ${b.technician?.name ?? 'technician'} to ${b.reference}` }; }],
    ['booking.cancel', 'Booking', (r) => { const b = r.pick(deps.bookings); return { id: b.id, summary: `Cancelled ${b.reference} with refund` }; }],
    ['technician.kyc.approve', 'Technician', (r) => { const t = r.pick(deps.technicians); return { id: t.id, summary: `Approved KYC for ${t.name}` }; }],
    ['technician.suspend', 'Technician', (r) => { const t = r.pick(deps.technicians); return { id: t.id, summary: `Suspended ${t.name}: repeated no-shows` }; }],
    ['payout.approve', 'Payout', (r) => ({ id: `po_${String(r.int(1, 30)).padStart(3, '0')}`, summary: 'Approved payout request' })],
    ['payout.paid', 'Payout', (r) => ({ id: `po_${String(r.int(1, 30)).padStart(3, '0')}`, summary: 'Marked payout as paid (NEFT)' })],
    ['coupon.create', 'Coupon', () => ({ id: 'cpn_clean200', summary: 'Created coupon CLEAN200' })],
    ['service.update', 'Service', () => ({ id: 'svc_split_ac_service', summary: 'Updated price of Split AC service to ₹499' })],
    ['settings.update', 'Settings', () => ({ id: 'booking', summary: 'Changed free cancellation window to 2 hours' })],
    ['product.stock.adjust', 'Product', () => ({ id: 'prod_led_bulb_9w', summary: 'Stock adjusted +50 (new shipment)' })],
    ['user.invite', 'AdminUser', () => ({ id: 'adm_customer_support', summary: 'Invited rohit@fixit.in as Customer support' })],
    ['role.update', 'Role', () => ({ id: 'BOOKING_MANAGER', summary: 'Granted coupons:view to Booking manager' })],
  ];
  const logs: AuditLog[] = [];
  for (let i = 0; i < 40; i++) {
    const [action, entityType, make] = rng.pick(templates);
    const actor = rng.pick(deps.admins.filter((a) => a.role !== 'CUSTOMER_SUPPORT'));
    const { id, summary } = make(rng);
    logs.push({ id: `aud_${String(i + 1).padStart(3, '0')}`, at: iso(addMinutes(now, -rng.int(10, 40 * 24 * 60))), actor: { id: actor.id, name: actor.name, role: actor.role }, action, entityType, entityId: id, summary, ip: `49.207.${rng.int(1, 254)}.${rng.int(1, 254)}` });
  }
  return logs.sort((a, b) => b.at.localeCompare(a.at));
}
