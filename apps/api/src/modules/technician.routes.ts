/**
 * Technician "self" endpoints (/tech/me/...): onboarding and KYC, bank details, availability and location,
 * dashboard, job requests, the job lifecycle (on the way -> arrived -> start OTP -> completed), checklist,
 * photos, extra work, payment collection, issues, earnings, ledger, payouts, reviews and notifications.
 *
 * Every route needs a technician session. A technician only ever sees or changes bookings assigned to
 * them; any other booking id answers 404. Booking payloads sent to the technician never carry `startOtp`:
 * the customer reads it out on site, which is what proves the technician is at the door.
 */
import { randomBytes } from 'node:crypto';
import type { Booking, JobRequest, KycDocument, Review, Technician } from '@fixit/api-client';
import { notify, requireTechnician } from '../auth/guards';
import {
  ASSIGNED_STATUSES, addTimeline, checklistFor, findBooking, findOpenJobRequest, openJobRequestsFor, recordPayment, transition, unassignTechnician, type Actor,
} from '../domain/bookings';
import { earningsSeries, earningsSummary, ledgerPage, requestPayout } from '../domain/ledger';
import { conflict, fail, notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef, type UploadedFile } from '../http/route';
import { clone, dateKey, endOfDay, maskAccount, nowIso, startOfDay, uid } from '../http/util';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
/** Job photos are shown in the customer, technician and admin apps for the life of the booking, so their signed URLs are long-lived. */
const PHOTO_URL_TTL_SECONDS = 10 * 365 * 24 * 3600;
const MAX_PHOTOS_PER_PHASE = 20;
const MAX_LIST = 100;
const MAX_TEXT = 2000;
const KYC_TYPES: KycDocument['type'][] = ['AADHAAR', 'PAN', 'DRIVING_LICENCE', 'ADDRESS_PROOF', 'CERTIFICATE', 'PHOTO'];
const IMAGE_TYPES: Record<string, string[]> = { 'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'] };
const KYC_FILE_TYPES: Record<string, string[]> = { ...IMAGE_TYPES, 'application/pdf': ['pdf'] };

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const actorOf = (t: Technician): Actor => ({ type: 'TECHNICIAN', name: t.name || 'Technician' });
const validCoordinates = (lat: unknown, lng: unknown): lat is number =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

/** Detached copy of a booking without the start OTP. Never strip the tracked document itself. */
function forTechnician(b: Booking): Booking {
  const copy = clone(b);
  delete copy.startOtp;
  return copy;
}
const requestForTechnician = (r: JobRequest): JobRequest => ({ ...r, booking: forTechnician(r.booking) });

/** The booking (by id or reference) when it is assigned to this technician; 404 otherwise. */
async function ownJob(ctx: Ctx, t: Technician, id: string): Promise<Booking> {
  const b = await findBooking(ctx.store, id);
  if (b.technician?.id !== t.id) notFound('Job');
  return b;
}

/** Detects the file type from its leading bytes. */
function sniffFile(buf: Buffer): string | null {
  const ascii = (from: number, to: number) => buf.subarray(from, to).toString('latin1');
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 5 && ascii(0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

/**
 * Checks an upload against the allowed types: the declared content type and the actual bytes must agree,
 * and so must the file name's extension when it has one (a Blob sent without a name arrives as "blob").
 */
function checkUpload(file: UploadedFile | undefined, allowed: Record<string, string[]>, missing: string, unsupported: string): { file: UploadedFile; contentType: string; ext: string } {
  if (!file || file.size === 0) validation(missing, { file: ['Required'] });
  if (file.size > MAX_UPLOAD_BYTES) fail(413, 'FILE_TOO_LARGE', 'File must be smaller than 8 MB', { file: ['File too large'] });
  const detected = sniffFile(file.data);
  const declared = file.contentType.toLowerCase().replace('image/jpg', 'image/jpeg');
  const extension = file.fileName.includes('.') ? file.fileName.split('.').pop()?.toLowerCase() ?? '' : '';
  const extensions = detected ? allowed[detected] : undefined;
  if (!detected || !extensions || declared !== detected || (extension !== '' && !extensions.includes(extension))) validation(unsupported, { file: ['Unsupported file type'] });
  return { file, contentType: detected, ext: extensions[0] as string };
}

/** Cleans a list of ids/labels from a request body; undefined when the field was not sent. */
function stringList(v: unknown, field: string, errors: Record<string, string[]>): string[] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string') || v.length > MAX_LIST) { errors[field] = ['Invalid value']; return undefined; }
  return [...new Set((v as string[]).map((x) => x.trim().slice(0, 100)).filter(Boolean))];
}

/** Category and service-area ids must exist. */
async function checkReferences(ctx: Ctx, categoryIds: string[] | undefined, serviceAreaIds: string[] | undefined, errors: Record<string, string[]>): Promise<void> {
  if (categoryIds?.length) {
    const known = new Set((await ctx.store.categories.all()).map((c) => c.id));
    if (categoryIds.some((id) => !known.has(id))) errors.categoryIds = ['Unknown category'];
  }
  if (serviceAreaIds?.length) {
    const known = new Set((await ctx.store.areas.all()).map((a) => a.id));
    if (serviceAreaIds.some((id) => !known.has(id))) errors.serviceAreaIds = ['Unknown service area'];
  }
}

const validEmail = (email: string) => /^\S+@\S+\.\S+$/.test(email) && email.length <= 254;

const REVIEW_SORTS: Record<string, string> = { createdAt: 'r.created_at', rating: 'r.rating' };

export const technicianRoutes: RouteDef[] = [
  /* ---------------- Profile & onboarding ---------------- */
  route('get', '/tech/me', (ctx) => requireTechnician(ctx)),

  route('post', '/tech/me/register', async (ctx) => {
    const t = await requireTechnician(ctx);
    const data = await ctx.body<{ name?: unknown; email?: unknown; experienceYears?: unknown; skills?: unknown; categoryIds?: unknown; serviceAreaIds?: unknown }>();
    const errors: Record<string, string[]> = {};
    const name = str(data.name).trim().slice(0, 120);
    const email = str(data.email).trim();
    const skills = stringList(data.skills, 'skills', errors);
    const categoryIds = stringList(data.categoryIds, 'categoryIds', errors);
    const serviceAreaIds = stringList(data.serviceAreaIds, 'serviceAreaIds', errors);
    if (!name) errors.name = ['Name is required'];
    if (email && !validEmail(email)) errors.email = ['Invalid email'];
    if (!errors.categoryIds && !categoryIds?.length) errors.categoryIds = ['Pick at least one category'];
    if (!errors.serviceAreaIds && !serviceAreaIds?.length) errors.serviceAreaIds = ['Pick at least one service area'];
    const years = data.experienceYears ?? 0;
    if (typeof years !== 'number' || !Number.isFinite(years) || years < 0 || years > 70) errors.experienceYears = ['Invalid value'];
    await checkReferences(ctx, categoryIds, serviceAreaIds, errors);
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    Object.assign(t, { name, email: email || null, experienceYears: years as number, skills: skills ?? [], categoryIds: categoryIds as string[], serviceAreaIds: serviceAreaIds as string[] });
    if (!t.avatarUrl) t.avatarUrl = `https://i.pravatar.cc/150?u=${t.id}`;
    ctx.status(201);
    return t;
  }),

  route('patch', '/tech/me', async (ctx) => {
    const t = await requireTechnician(ctx);
    const data = await ctx.body<{ name?: unknown; email?: unknown; skills?: unknown; categoryIds?: unknown; serviceAreaIds?: unknown }>();
    if (data.name !== undefined && !str(data.name).trim()) validation('Name is required', { name: ['Required'] });
    const errors: Record<string, string[]> = {};
    const email = str(data.email).trim();
    if (data.email != null && email && !validEmail(email)) errors.email = ['Invalid email'];
    const skills = stringList(data.skills, 'skills', errors);
    const categoryIds = stringList(data.categoryIds, 'categoryIds', errors);
    const serviceAreaIds = stringList(data.serviceAreaIds, 'serviceAreaIds', errors);
    await checkReferences(ctx, categoryIds, serviceAreaIds, errors);
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    // Only these five fields can be changed here; status, rating, KYC and bank have their own flows.
    if (data.name !== undefined) t.name = str(data.name).trim().slice(0, 120);
    if (data.email !== undefined) t.email = email || null;
    if (skills) t.skills = skills;
    if (categoryIds) t.categoryIds = categoryIds;
    if (serviceAreaIds) t.serviceAreaIds = serviceAreaIds;
    return t;
  }),

  route('post', '/tech/me/kyc', async (ctx) => {
    const t = await requireTechnician(ctx);
    const fd = await ctx.formData();
    const type = String(fd.get('type') ?? '') as KycDocument['type'];
    if (!KYC_TYPES.includes(type)) validation('Unknown document type', { type: ['Invalid'] });
    const { file, contentType, ext } = checkUpload(fd.file('file'), KYC_FILE_TYPES, 'Please attach a file', 'Upload a JPEG, PNG, WebP or PDF file');
    // The document carries no URL: the file is private and found through its `files` row (same id as the document).
    const key = `kyc/${t.id}/${randomBytes(16).toString('hex')}.${ext}`;
    await ctx.services.storage.put(key, file.data, contentType);
    const fileName = (file.fileName === 'blob' || !file.fileName.trim() ? `${type.toLowerCase()}.${ext}` : file.fileName).slice(0, 200);
    const doc: KycDocument = { id: uid('kyc'), type, fileName, uploadedAt: nowIso(), status: 'PENDING' };
    ctx.store.files.add({ id: doc.id, key, fileName, contentType, size: file.size, purpose: `kyc:${type}`, ownerId: t.id, createdAt: doc.uploadedAt });
    t.kycDocuments = t.kycDocuments.filter((d) => d.type !== type).concat(doc);
    ctx.status(201);
    return doc;
  }, { maxFileBytes: MAX_UPLOAD_BYTES }),

  route('post', '/tech/me/kyc/submit', async (ctx) => {
    const t = await requireTechnician(ctx);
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
    const t = await requireTechnician(ctx);
    const data = await ctx.body<{ accountHolder?: unknown; accountNumber?: unknown; ifsc?: unknown }>();
    const accountHolder = str(data.accountHolder).trim().slice(0, 120);
    const accountNumber = str(data.accountNumber).trim();
    const ifsc = str(data.ifsc).trim().toUpperCase();
    const errors: Record<string, string[]> = {};
    if (!accountHolder) errors.accountHolder = ['Required'];
    if (!/^\d{9,18}$/.test(accountNumber)) errors.accountNumber = ['Enter a valid account number'];
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) errors.ifsc = ['Enter a valid IFSC'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    // Only the masked number is kept. The full account number is not stored anywhere (no secret store yet).
    t.bank = { accountHolder, accountNumberMasked: maskAccount(accountNumber), ifsc, verified: false };
    return t.bank;
  }),

  route('post', '/tech/me/availability', async (ctx) => {
    const t = await requireTechnician(ctx);
    const { online } = await ctx.body<{ online?: unknown }>();
    if (t.kycStatus !== 'APPROVED' || !t.active) conflict('NOT_APPROVED', 'You can go online once your KYC is approved');
    t.online = !!online;
    t.lastActiveAt = nowIso();
    return { online: t.online };
  }),

  route('post', '/tech/me/location', async (ctx) => {
    const t = await requireTechnician(ctx);
    const { lat, lng } = await ctx.body<{ lat?: unknown; lng?: unknown }>();
    if (typeof lat !== 'number' || typeof lng !== 'number') validation('lat and lng are required', { lat: ['Required'], lng: ['Required'] });
    if (!validCoordinates(lat, lng)) validation('lat must be between -90 and 90 and lng between -180 and 180', { lat: ['Invalid'], lng: ['Invalid'] });
    const now = nowIso();
    await ctx.store.technicianLocations.put(t.id, { lat, lng: lng as number, updatedAt: now });
    t.lastActiveAt = now;
    return undefined;
  }),

  /* ---------------- Dashboard & job requests ---------------- */
  route('get', '/tech/me/dashboard', async (ctx) => {
    const t = await requireTechnician(ctx);
    const now = new Date();
    const jobsToday = await ctx.store.bookings.find(
      { technicianId: t.id, status: [...ASSIGNED_STATUSES, 'COMPLETED'], scheduledStart: { gte: startOfDay(now), lte: endOfDay(now) } },
      { sort: 'scheduledStart:asc', limit: MAX_LIST },
    );
    const newRequests = (await openJobRequestsFor(ctx.store, t.id)).map(requestForTechnician);
    return {
      earnings: await earningsSummary(ctx.store, t), jobsToday: jobsToday.map(forTechnician), newRequests, rating: t.rating, completed: t.jobsCompleted, pending: newRequests.length,
      upcoming: await ctx.store.bookings.count({ technicianId: t.id, status: ASSIGNED_STATUSES, scheduledStart: { gt: now } }),
    };
  }),

  route('get', '/tech/me/requests', async (ctx) => {
    const t = await requireTechnician(ctx);
    return (await openJobRequestsFor(ctx.store, t.id)).map(requestForTechnician);
  }),

  route('post', '/tech/me/requests/:id/respond', async (ctx) => {
    const t = await requireTechnician(ctx);
    const req = await findOpenJobRequest(ctx.store, t.id, ctx.param('id'));
    if (!req) notFound('Job request');
    const { accept, reason } = await ctx.body<{ accept?: unknown; reason?: unknown }>();
    const b = await ctx.store.bookings.get(req.booking.id);
    if (!b) notFound('Job request');
    if (accept) {
      req.status = 'ACCEPTED';
      await transition(ctx.store, b, 'TECHNICIAN_ACCEPTED', actorOf(t));
      notify(ctx.store, b.customer.id, { title: 'Technician confirmed', body: `${t.name} has accepted your booking ${b.reference}.`, type: 'BOOKING', link: `/bookings/${b.id}` });
      return forTechnician(b);
    }
    req.status = 'DECLINED';
    await unassignTechnician(ctx.store, b, actorOf(t), str(reason).trim().slice(0, 500) || 'Declined by technician');
    return null;
  }),

  /* ---------------- Jobs ---------------- */
  route('get', '/tech/me/jobs', async (ctx) => {
    const t = await requireTechnician(ctx);
    const status = ctx.query('status') ?? 'all';
    const input = ctx.listQuery();
    const now = new Date();
    let page;
    if (status === 'today') page = await ctx.store.bookings.list({ ...input, sort: input.sort ?? 'scheduledStart:asc' }, { technicianId: t.id, status: { ne: 'CANCELLED' }, scheduledStart: { gte: startOfDay(now), lte: endOfDay(now) } });
    else if (status === 'upcoming') page = await ctx.store.bookings.list({ ...input, sort: input.sort ?? 'scheduledStart:asc' }, { technicianId: t.id, status: ASSIGNED_STATUSES, scheduledStart: { gt: now } });
    else if (status === 'completed') page = await ctx.store.bookings.list({ ...input, sort: input.sort ?? 'scheduledStart:desc' }, { technicianId: t.id, status: 'COMPLETED' });
    else page = await ctx.store.bookings.list(input, { technicianId: t.id });
    return { ...page, items: page.items.map(forTechnician) };
  }),

  route('get', '/tech/me/jobs/:id', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    return { ...forTechnician(b), checklist: await checklistFor(ctx.store, b) };
  }),

  route('post', '/tech/me/jobs/:id/status', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    const { status, lat, lng } = await ctx.body<{ status?: unknown; lat?: unknown; lng?: unknown }>();
    if (status !== 'ON_THE_WAY' && status !== 'ARRIVED' && status !== 'COMPLETED') validation('status must be ON_THE_WAY, ARRIVED or COMPLETED', { status: ['Invalid'] });
    if (status === 'COMPLETED') {
      const required = ((await ctx.store.checklists.get(b.id))?.items ?? []).filter((c) => c.required && !c.done);
      if (required.length) fail(422, 'CHECKLIST_INCOMPLETE', 'Complete all required checklist items before finishing the job', { checklist: required.map((c) => c.label) });
    }
    // A missing or unusable position never blocks the status change.
    if (validCoordinates(lat, lng)) await ctx.store.technicianLocations.put(t.id, { lat, lng: lng as number, updatedAt: nowIso() });
    await transition(ctx.store, b, status, actorOf(t));
    if (status === 'ON_THE_WAY') notify(ctx.store, b.customer.id, { title: 'Technician on the way', body: `${t.name} is heading to your location for ${b.reference}.`, type: 'BOOKING', link: `/bookings/${b.id}` });
    if (status === 'ARRIVED') notify(ctx.store, b.customer.id, { title: 'Technician arrived', body: `Share the start OTP ${b.startOtp} with ${t.name} to begin.`, type: 'BOOKING', link: `/bookings/${b.id}` });
    return forTechnician(b);
  }),

  route('post', '/tech/me/jobs/:id/start', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    const { otp } = await ctx.body<{ otp?: unknown }>();
    if (b.status !== 'ARRIVED') conflict('INVALID_TRANSITION', `Mark yourself as arrived before starting the job (current status ${b.status})`);
    if (!b.startOtp || str(otp).trim() !== b.startOtp) fail(422, 'INVALID_OTP', 'Incorrect start OTP. Ask the customer for the 4-digit code in their app.', { otp: ['Incorrect OTP'] });
    return forTechnician(await transition(ctx.store, b, 'IN_PROGRESS', actorOf(t), 'Start OTP verified'));
  }),

  route('put', '/tech/me/jobs/:id/checklist', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    const { items } = await ctx.body<{ items?: unknown }>();
    const list = await checklistFor(ctx.store, b);
    for (const u of Array.isArray(items) ? (items as { id?: unknown; done?: unknown }[]) : []) {
      const c = u && typeof u === 'object' ? list.find((x) => x.id === u.id) : undefined;
      if (c) c.done = !!u.done;
    }
    return list;
  }),

  route('post', '/tech/me/jobs/:id/photos', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    const fd = await ctx.formData();
    const phase = String(fd.get('phase') ?? '');
    if (phase !== 'before' && phase !== 'after') validation('phase must be before or after', { phase: ['Invalid'] });
    const { file, contentType, ext } = checkUpload(fd.file('file'), IMAGE_TYPES, 'Please attach a photo', 'Upload a JPEG, PNG or WebP photo');
    b.photos ??= { before: [], after: [] };
    if (b.photos[phase].length >= MAX_PHOTOS_PER_PHASE) validation(`You can upload up to ${MAX_PHOTOS_PER_PHASE} ${phase} photos`, { file: ['Too many photos'] });
    const key = `jobs/${b.id}/${randomBytes(16).toString('hex')}.${ext}`;
    await ctx.services.storage.put(key, file.data, contentType);
    ctx.store.files.add({ id: uid('file'), key, fileName: file.fileName.slice(0, 200), contentType, size: file.size, purpose: `job-photo:${phase}`, ownerId: t.id, createdAt: nowIso() });
    const url = ctx.services.storage.signedUrl(key, PHOTO_URL_TTL_SECONDS);
    b.photos[phase].push(url);
    b.updatedAt = nowIso();
    ctx.status(201);
    return { url };
  }, { maxFileBytes: MAX_UPLOAD_BYTES }),

  route('post', '/tech/me/jobs/:id/extra-work', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    if (!['ARRIVED', 'IN_PROGRESS'].includes(b.status)) conflict('INVALID_TRANSITION', 'Extra work can only be added while on site');
    const { items } = await ctx.body<{ items?: unknown }>();
    const list = Array.isArray(items) ? (items as { label?: unknown; amount?: unknown }[]) : [];
    const ok = (i: { label?: unknown; amount?: unknown }) => !!i && typeof i === 'object' && typeof i.label === 'string' && !!i.label.trim() && typeof i.amount === 'number' && Number.isFinite(i.amount) && i.amount > 0;
    if (!list.length || list.length > MAX_LIST || !list.every(ok)) validation('Each item needs a label and a positive amount', { items: ['Invalid'] });
    const added = list.map((i) => ({ label: (i.label as string).trim().slice(0, 200), amount: Math.round(i.amount as number), approvedByCustomer: false }));
    b.extraWork = [...(b.extraWork ?? []), ...added];
    addTimeline(b, 'NOTE', actorOf(t), added.map((i) => `${i.label} ₹${(i.amount / 100).toFixed(0)}`).join(', '), 'Extra work proposed');
    notify(ctx.store, b.customer.id, { title: 'Approval needed', body: `${t.name} has proposed extra work on ${b.reference}. Review and approve in the app.`, type: 'BOOKING', link: `/bookings/${b.id}` });
    return forTechnician(b);
  }),

  route('post', '/tech/me/jobs/:id/collect-payment', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    const { method, reference } = await ctx.body<{ method?: unknown; reference?: unknown }>();
    if (b.paymentStatus === 'PAID') conflict('ALREADY_PAID', 'This booking is already paid');
    if (b.paymentMethod !== 'PAY_AFTER_SERVICE') conflict('NOT_COLLECTIBLE', 'This booking was prepaid online');
    if (!['IN_PROGRESS', 'COMPLETED'].includes(b.status)) conflict('INVALID_TRANSITION', 'Collect payment once the work is done');
    if (method !== 'CASH' && method !== 'UPI') validation('method must be CASH or UPI', { method: ['Invalid'] });
    // The technician's own word that money changed hands: recorded as given, with no gateway id. The UPI
    // reference they typed is kept as the transaction reference only, so a later refund never sends it to the gateway.
    const txn = recordPayment(ctx.store, b, method === 'UPI' ? 'UPI' : 'PAY_AFTER_SERVICE', null, actorOf(t));
    const ref = str(reference).trim().slice(0, 100);
    if (ref) txn.reference = ref;
    return forTechnician(b);
  }),

  route('post', '/tech/me/jobs/:id/issues', async (ctx) => {
    const t = await requireTechnician(ctx);
    const b = await ownJob(ctx, t, ctx.param('id'));
    const data = await ctx.body<{ reason?: unknown; description?: unknown }>();
    const reason = str(data.reason).trim().slice(0, 200);
    const description = str(data.description).trim().slice(0, MAX_TEXT);
    if (!reason) validation('Reason is required', { reason: ['Required'] });
    ctx.store.issues.add({ id: uid('iss'), bookingId: b.id, technicianId: t.id, reason, description, at: nowIso() });
    addTimeline(b, 'NOTE', actorOf(t), `${reason}${description ? `: ${description}` : ''}`, 'Issue reported');
    return undefined;
  }),

  /* ---------------- Earnings, ledger, payouts ---------------- */
  route('get', '/tech/me/earnings/statement', async (ctx) => {
    const t = await requireTechnician(ctx);
    const month = ctx.query('month') ?? dateKey(new Date()).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) validation('month must be YYYY-MM', { month: ['Invalid'] });
    // Placeholder link, as in the mock: statement PDFs are not generated yet.
    return { url: `https://mock.fixit.in/statements/${t.id}/${month}.pdf` };
  }),

  route('get', '/tech/me/earnings', async (ctx) => {
    const t = await requireTechnician(ctx);
    const range = ctx.query('range');
    return { summary: await earningsSummary(ctx.store, t), series: await earningsSeries(ctx.store, t, range === 'day' || range === 'month' ? range : 'week') };
  }),

  route('get', '/tech/me/ledger', async (ctx) => {
    const t = await requireTechnician(ctx);
    return ledgerPage(ctx.store, t.id, ctx.listQuery());
  }),

  route('get', '/tech/me/payouts', async (ctx) => {
    const t = await requireTechnician(ctx);
    return ctx.store.payouts.list(ctx.listQuery(), { technicianId: t.id });
  }),

  route('post', '/tech/me/payouts', async (ctx) => {
    const t = await requireTechnician(ctx);
    const { amount } = await ctx.body<{ amount?: unknown }>();
    const payout = await requestPayout(ctx.store, t, typeof amount === 'number' || typeof amount === 'string' ? Number(amount) : NaN);
    ctx.status(201);
    return payout;
  }),

  /* ---------------- Reviews & notifications ---------------- */
  route('get', '/tech/me/reviews', async (ctx) => {
    const t = await requireTechnician(ctx);
    const { page, pageSize, sort, q } = ctx.listQuery();
    const params: unknown[] = [t.id];
    let where = 'b.technician_id = $1';
    if (q) { params.push(`%${q.toLowerCase()}%`); where += ` AND r.search LIKE $${params.length}`; }
    const [field, dir] = (sort ?? 'createdAt:desc').split(':');
    const column = REVIEW_SORTS[field ?? ''] ?? 'r.created_at';
    const direction = dir === 'asc' ? 'ASC' : 'DESC';
    const from = `FROM reviews r JOIN bookings b ON b.id = r.booking_id WHERE ${where}`;
    const total = Number((await ctx.store.sql<{ n: number | string }>(`SELECT count(*) AS n ${from}`, params))[0]?.n ?? 0);
    const rows = await ctx.store.sql<{ doc: Review }>(`SELECT r.doc AS doc ${from} ORDER BY ${column} ${direction}, r.seq ${direction} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
    return { items: rows.map((r) => r.doc), page, pageSize, total };
  }),

  route('get', '/tech/me/notifications', async (ctx) => {
    const t = await requireTechnician(ctx);
    return ctx.store.notifications.list(ctx.listQuery(), { owner: t.id });
  }),
];
