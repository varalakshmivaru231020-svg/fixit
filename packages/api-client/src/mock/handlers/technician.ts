import type { Address, Booking, ChecklistItem, KycDocument, Technician } from '../../types';
import { db } from '../db';
import { notify, requireTechnician } from '../domain/auth';
import { ACTIVE_STATUSES, ASSIGNED_STATUSES, findBooking, recordPayment, transition, unassignTechnician } from '../domain/bookings';
import { earningsSeries, earningsSummary, ledgerOf, requestPayout } from '../domain/ledger';
import { DEFAULT_CHECKLIST } from '../seed/bookings';
import { conflict, dateKey, fail, notFound, paginate, route, uid, validation, maskAccount } from '../util';

function ownJob(t: Technician, id: string): Booking {
  const b = findBooking(id);
  if (b.technician?.id !== t.id) notFound('Job');
  return b;
}
const actorOf = (t: Technician) => ({ type: 'TECHNICIAN' as const, name: t.name || 'Technician' });
const todayKey = () => dateKey(new Date());

export const technicianHandlers = [
  route('get', '/tech/me', (ctx) => requireTechnician(ctx)),

  route('post', '/tech/me/register', async (ctx) => {
    const t = requireTechnician(ctx);
    const data = await ctx.body<{ name?: string; email?: string; experienceYears?: number; skills?: string[]; categoryIds?: string[]; serviceAreaIds?: string[]; address?: Omit<Address, 'id' | 'isDefault' | 'label'>; emergencyContact?: { name: string; phone: string } }>();
    const errors: Record<string, string[]> = {};
    if (!data.name?.trim()) errors.name = ['Name is required'];
    if (!data.categoryIds?.length) errors.categoryIds = ['Pick at least one category'];
    if (!data.serviceAreaIds?.length) errors.serviceAreaIds = ['Pick at least one service area'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    Object.assign(t, { name: data.name?.trim(), email: data.email || null, experienceYears: data.experienceYears ?? 0, skills: data.skills ?? [], categoryIds: data.categoryIds, serviceAreaIds: data.serviceAreaIds });
    if (!t.avatarUrl) t.avatarUrl = `https://i.pravatar.cc/150?u=${t.id}`;
    ctx.status(201);
    return t;
  }),

  route('patch', '/tech/me', async (ctx) => {
    const t = requireTechnician(ctx);
    const data = await ctx.body<Partial<Pick<Technician, 'name' | 'email' | 'skills' | 'categoryIds' | 'serviceAreaIds'>>>();
    if (data.name !== undefined && !data.name.trim()) validation('Name is required', { name: ['Required'] });
    Object.assign(t, data);
    return t;
  }),

  route('post', '/tech/me/kyc', async (ctx) => {
    const t = requireTechnician(ctx);
    const fd = await ctx.formData();
    const type = String(fd.get('type') ?? '') as KycDocument['type'];
    const file = fd.get('file');
    if (!['AADHAAR', 'PAN', 'DRIVING_LICENCE', 'ADDRESS_PROOF', 'CERTIFICATE', 'PHOTO'].includes(type)) validation('Unknown document type', { type: ['Invalid'] });
    if (!file) validation('Please attach a file', { file: ['Required'] });
    const fileName = file instanceof File ? file.name : `${type.toLowerCase()}.pdf`;
    const doc: KycDocument = { id: uid('kyc'), type, fileName, uploadedAt: new Date().toISOString(), status: 'PENDING' };
    t.kycDocuments = t.kycDocuments.filter((d) => d.type !== type).concat(doc);
    ctx.status(201);
    return doc;
  }),

  route('post', '/tech/me/kyc/submit', (ctx) => {
    const t = requireTechnician(ctx);
    if (t.kycStatus === 'APPROVED') conflict('ALREADY_APPROVED', 'Your KYC is already approved');
    if (t.kycStatus === 'UNDER_REVIEW') conflict('ALREADY_SUBMITTED', 'Your KYC is already under review');
    const types = new Set(t.kycDocuments.map((d) => d.type));
    if (!types.has('AADHAAR') || !types.has('PAN') || !types.has('PHOTO')) validation('Upload Aadhaar, PAN and a photo before submitting', { kycDocuments: ['Aadhaar, PAN and photo are required'] });
    t.kycStatus = 'UNDER_REVIEW';
    t.rejectionReason = null;
    for (const d of t.kycDocuments) if (d.status === 'REJECTED') d.status = 'PENDING';
    return t;
  }),

  route('put', '/tech/me/bank', async (ctx) => {
    const t = requireTechnician(ctx);
    const { accountHolder, accountNumber, ifsc } = await ctx.body<{ accountHolder?: string; accountNumber?: string; ifsc?: string }>();
    const errors: Record<string, string[]> = {};
    if (!accountHolder?.trim()) errors.accountHolder = ['Required'];
    if (!/^\d{9,18}$/.test(accountNumber ?? '')) errors.accountNumber = ['Enter a valid account number'];
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test((ifsc ?? '').toUpperCase())) errors.ifsc = ['Enter a valid IFSC'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    t.bank = { accountHolder: (accountHolder as string).trim(), accountNumberMasked: maskAccount(accountNumber as string), ifsc: (ifsc as string).toUpperCase(), verified: false };
    return t.bank;
  }),

  route('post', '/tech/me/availability', async (ctx) => {
    const t = requireTechnician(ctx);
    const { online } = await ctx.body<{ online?: boolean }>();
    if (t.kycStatus !== 'APPROVED' || !t.active) conflict('NOT_APPROVED', 'You can go online once your KYC is approved');
    t.online = !!online;
    t.lastActiveAt = new Date().toISOString();
    return { online: t.online };
  }),

  route('get', '/tech/me/dashboard', (ctx) => {
    const t = requireTechnician(ctx);
    const today = todayKey();
    const mine = db.bookings.filter((b) => b.technician?.id === t.id);
    const jobsToday = mine.filter((b) => dateKey(b.scheduledStart) === today && (ASSIGNED_STATUSES.includes(b.status) || b.status === 'COMPLETED')).sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
    const newRequests = db.jobRequests.filter((r) => r.booking.technician?.id === t.id && r.booking.status === 'TECHNICIAN_ASSIGNED');
    return {
      earnings: earningsSummary(t), jobsToday, newRequests, rating: t.rating, completed: t.jobsCompleted, pending: newRequests.length,
      upcoming: mine.filter((b) => ASSIGNED_STATUSES.includes(b.status) && new Date(b.scheduledStart).getTime() > Date.now()).length,
    };
  }),

  route('get', '/tech/me/requests', (ctx) => { const t = requireTechnician(ctx); return db.jobRequests.filter((r) => r.booking.technician?.id === t.id && r.booking.status === 'TECHNICIAN_ASSIGNED'); }),

  route('post', '/tech/me/requests/:id/respond', async (ctx) => {
    const t = requireTechnician(ctx);
    const req = db.jobRequests.find((r) => (r.id === ctx.param('id') || r.booking.id === ctx.param('id')) && r.booking.technician?.id === t.id);
    if (!req) notFound('Job request');
    const { accept, reason } = await ctx.body<{ accept?: boolean; reason?: string }>();
    const b = req.booking;
    db.jobRequests = db.jobRequests.filter((r) => r !== req);
    if (accept) {
      transition(b, 'TECHNICIAN_ACCEPTED', actorOf(t));
      notify(b.customer.id, { title: 'Technician confirmed', body: `${t.name} has accepted your booking ${b.reference}.`, type: 'BOOKING', link: `/bookings/${b.id}` });
      return b;
    }
    unassignTechnician(b, actorOf(t), reason?.trim() || 'Declined by technician');
    return null;
  }),

  route('get', '/tech/me/jobs', (ctx) => {
    const t = requireTechnician(ctx);
    const status = ctx.query('status') ?? 'all';
    const today = todayKey();
    let list = db.bookings.filter((b) => b.technician?.id === t.id);
    if (status === 'today') list = list.filter((b) => dateKey(b.scheduledStart) === today && b.status !== 'CANCELLED').sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
    else if (status === 'upcoming') list = list.filter((b) => ASSIGNED_STATUSES.includes(b.status) && new Date(b.scheduledStart).getTime() > Date.now()).sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
    else if (status === 'completed') list = list.filter((b) => b.status === 'COMPLETED').sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart));
    return paginate(list, ctx.url);
  }),

  route('get', '/tech/me/jobs/:id', (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const svc = db.services.find((s) => s.id === b.items[0]?.serviceId);
    const checklist = (db.checklists[b.id] ??= svc ? DEFAULT_CHECKLIST(svc) : []);
    return { ...b, checklist };
  }),

  route('post', '/tech/me/jobs/:id/status', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const { status, lat, lng } = await ctx.body<{ status?: 'ON_THE_WAY' | 'ARRIVED' | 'COMPLETED'; lat?: number; lng?: number }>();
    if (status !== 'ON_THE_WAY' && status !== 'ARRIVED' && status !== 'COMPLETED') validation('status must be ON_THE_WAY, ARRIVED or COMPLETED', { status: ['Invalid'] });
    if (status === 'COMPLETED') {
      const required = (db.checklists[b.id] ?? []).filter((c) => c.required && !c.done);
      if (required.length) fail(422, 'CHECKLIST_INCOMPLETE', 'Complete all required checklist items before finishing the job', { checklist: required.map((c) => c.label) });
    }
    if (typeof lat === 'number' && typeof lng === 'number') db.technicianLocations[t.id] = { lat, lng, updatedAt: new Date().toISOString() };
    transition(b, status, actorOf(t));
    if (status === 'ON_THE_WAY') notify(b.customer.id, { title: 'Technician on the way', body: `${t.name} is heading to your location for ${b.reference}.`, type: 'BOOKING', link: `/bookings/${b.id}` });
    if (status === 'ARRIVED') notify(b.customer.id, { title: 'Technician arrived', body: `Share the start OTP ${b.startOtp} with ${t.name} to begin.`, type: 'BOOKING', link: `/bookings/${b.id}` });
    return b;
  }),

  route('post', '/tech/me/jobs/:id/start', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const { otp } = await ctx.body<{ otp?: string }>();
    if (b.status !== 'ARRIVED') conflict('INVALID_TRANSITION', `Mark yourself as arrived before starting the job (current status ${b.status})`);
    if ((otp ?? '').trim() !== b.startOtp) fail(422, 'INVALID_OTP', 'Incorrect start OTP. Ask the customer for the 4-digit code in their app.', { otp: ['Incorrect OTP'] });
    return transition(b, 'IN_PROGRESS', actorOf(t), 'Start OTP verified');
  }),

  route('put', '/tech/me/jobs/:id/checklist', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const { items } = await ctx.body<{ items?: { id: string; done: boolean }[] }>();
    const svc = db.services.find((s) => s.id === b.items[0]?.serviceId);
    const list: ChecklistItem[] = (db.checklists[b.id] ??= svc ? DEFAULT_CHECKLIST(svc) : []);
    for (const u of items ?? []) { const c = list.find((x) => x.id === u.id); if (c) c.done = !!u.done; }
    return list;
  }),

  route('post', '/tech/me/jobs/:id/photos', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const fd = await ctx.formData();
    const phase = String(fd.get('phase') ?? '');
    if (phase !== 'before' && phase !== 'after') validation('phase must be before or after', { phase: ['Invalid'] });
    if (!fd.get('file')) validation('Please attach a photo', { file: ['Required'] });
    const url = `https://picsum.photos/seed/${b.id}-${phase}-${uid('')}/480/360`;
    b.photos ??= { before: [], after: [] };
    b.photos[phase].push(url);
    b.updatedAt = new Date().toISOString();
    ctx.status(201);
    return { url };
  }),

  route('post', '/tech/me/jobs/:id/extra-work', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    if (!['ARRIVED', 'IN_PROGRESS'].includes(b.status)) conflict('INVALID_TRANSITION', 'Extra work can only be added while on site');
    const { items } = await ctx.body<{ items?: { label: string; amount: number }[] }>();
    if (!items?.length || items.some((i) => !i.label?.trim() || !(i.amount > 0))) validation('Each item needs a label and a positive amount', { items: ['Invalid'] });
    b.extraWork = [...(b.extraWork ?? []), ...items.map((i) => ({ label: i.label.trim(), amount: Math.round(i.amount), approvedByCustomer: false }))];
    b.timeline.push({ id: uid('ev'), status: 'NOTE', title: 'Extra work proposed', note: items.map((i) => `${i.label} ₹${(i.amount / 100).toFixed(0)}`).join(', '), at: new Date().toISOString(), actor: actorOf(t) });
    b.updatedAt = new Date().toISOString();
    notify(b.customer.id, { title: 'Approval needed', body: `${t.name} has proposed extra work on ${b.reference}. Review and approve in the app.`, type: 'BOOKING', link: `/bookings/${b.id}` });
    return b;
  }),

  route('post', '/tech/me/jobs/:id/collect-payment', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const { method, reference } = await ctx.body<{ method?: 'CASH' | 'UPI'; reference?: string }>();
    if (b.paymentStatus === 'PAID') conflict('ALREADY_PAID', 'This booking is already paid');
    if (b.paymentMethod !== 'PAY_AFTER_SERVICE') conflict('NOT_COLLECTIBLE', 'This booking was prepaid online');
    if (!['IN_PROGRESS', 'COMPLETED'].includes(b.status)) conflict('INVALID_TRANSITION', 'Collect payment once the work is done');
    if (method !== 'CASH' && method !== 'UPI') validation('method must be CASH or UPI', { method: ['Invalid'] });
    recordPayment(b, method === 'UPI' ? 'UPI' : 'PAY_AFTER_SERVICE', reference ?? null, actorOf(t));
    return b;
  }),

  route('post', '/tech/me/jobs/:id/issues', async (ctx) => {
    const t = requireTechnician(ctx);
    const b = ownJob(t, ctx.param('id'));
    const { reason, description } = await ctx.body<{ reason?: string; description?: string }>();
    if (!reason?.trim()) validation('Reason is required', { reason: ['Required'] });
    db.issues.push({ bookingId: b.id, technicianId: t.id, reason: reason.trim(), description: description ?? '', at: new Date().toISOString() });
    b.timeline.push({ id: uid('ev'), status: 'NOTE', title: 'Issue reported', note: `${reason}${description ? `: ${description}` : ''}`, at: new Date().toISOString(), actor: actorOf(t) });
    return undefined;
  }),

  route('get', '/tech/me/earnings/statement', (ctx) => {
    const t = requireTechnician(ctx);
    const month = ctx.query('month') ?? dateKey(new Date()).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) validation('month must be YYYY-MM', { month: ['Invalid'] });
    return { url: `https://mock.fixit.in/statements/${t.id}/${month}.pdf` };
  }),
  route('get', '/tech/me/earnings', (ctx) => {
    const t = requireTechnician(ctx);
    const range = (ctx.query('range') ?? 'week') as 'day' | 'week' | 'month';
    return { summary: earningsSummary(t), series: earningsSeries(t, ['day', 'week', 'month'].includes(range) ? range : 'week') };
  }),
  route('get', '/tech/me/ledger', (ctx) => { const t = requireTechnician(ctx); return paginate([...ledgerOf(t.id)].reverse(), ctx.url); }),
  route('get', '/tech/me/payouts', (ctx) => { const t = requireTechnician(ctx); return paginate(db.payouts.filter((p) => p.technician.id === t.id), ctx.url); }),
  route('post', '/tech/me/payouts', async (ctx) => {
    const t = requireTechnician(ctx);
    const { amount } = await ctx.body<{ amount?: number }>();
    ctx.status(201);
    return requestPayout(t, Number(amount));
  }),
  route('get', '/tech/me/reviews', (ctx) => {
    const t = requireTechnician(ctx);
    const list = db.bookings.filter((b) => b.technician?.id === t.id && b.review).map((b) => b.review as NonNullable<Booking['review']>).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return paginate(list, ctx.url);
  }),
  route('post', '/tech/me/location', async (ctx) => {
    const t = requireTechnician(ctx);
    const { lat, lng } = await ctx.body<{ lat?: number; lng?: number }>();
    if (typeof lat !== 'number' || typeof lng !== 'number') validation('lat and lng are required', { lat: ['Required'], lng: ['Required'] });
    db.technicianLocations[t.id] = { lat, lng, updatedAt: new Date().toISOString() };
    t.lastActiveAt = new Date().toISOString();
    return undefined;
  }),
  route('get', '/tech/me/notifications', (ctx) => { const t = requireTechnician(ctx); return paginate(db.notifications[t.id] ?? [], ctx.url); }),
];

export { ACTIVE_STATUSES };
