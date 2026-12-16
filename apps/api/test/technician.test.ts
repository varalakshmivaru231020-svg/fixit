import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Api, Booking } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assignTechnician } from '../src/domain/bookings';
import { postLedger } from '../src/domain/ledger';
import { addDays, clone, uid } from '../src/http/util';
import { createStore, type AppStore } from '../src/store/store';
import { expectHttpError, startTestServer, type TestServer } from './helpers';

let s: TestServer;
let tech: Api;
let techId: string;
let categoryId: string;
let areaId: string;
let refSeq = 0;

const START_OTP = '4321';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const png = () => new Blob([PNG], { type: 'image/png' });
const pdf = () => new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' });

/** Runs fn in its own committed transaction, like a request handler or job. */
function tx<T>(fn: (store: AppStore) => Promise<T>): Promise<T> {
  return s.built.db.transaction(async (q) => { const store = createStore(q); const out = await fn(store); await store.flush(); return out; });
}

/** A new pay-after-service booking (copied from a seeded one) assigned to the technician, far enough ahead to clash with nothing. */
async function assignedJob(technicianId: string, daysAhead: number): Promise<Booking> {
  return tx(async (store) => {
    const template = (await store.bookings.find(undefined, { limit: 1 }))[0]!;
    const technician = (await store.technicians.get(technicianId))!;
    const start = addDays(new Date(), daysAhead);
    const now = new Date().toISOString();
    const b: Booking = {
      ...clone(template), id: uid('bk'), reference: `FX-T${9000 + refSeq++}`, status: 'CONFIRMED', technician: null, paymentMethod: 'PAY_AFTER_SERVICE', paymentStatus: 'PAY_AFTER_SERVICE',
      scheduledStart: start.toISOString(), scheduledEnd: new Date(start.getTime() + 3_600_000).toISOString(), startOtp: START_OTP, timeline: [], review: null, extraWork: [],
      photos: { before: [], after: [] }, cancellationReason: null, invoiceUrl: null, createdAt: now, updatedAt: now,
    };
    store.bookings.add(b);
    await assignTechnician(store, b, technician, { type: 'ADMIN', name: 'Test Admin' });
    return clone(b);
  });
}

beforeAll(async () => {
  s = await startTestServer();
  const demo = await s.technician();
  tech = demo.api;
  techId = demo.id;
  await tx(async (store) => {
    categoryId = (await store.categories.all())[0]!.id;
    areaId = (await store.areas.all())[0]!.id;
  });
});
afterAll(async () => {
  // Uploads land in per-technician / per-booking folders whose ids exist only in this run.
  const keys = await tx(async (store) => (await store.files.all()).map((f) => f.key).filter((k) => k.startsWith('kyc/') || k.startsWith('jobs/')));
  for (const dir of new Set(keys.map((k) => path.dirname(k)))) await rm(path.resolve(s.built.cfg.uploadDir, dir), { recursive: true, force: true });
  await s.close();
});

describe('technician session', () => {
  it('rejects anonymous callers and customer tokens', async () => {
    await expectHttpError(s.anon.technician.profile(), 401);
    await expectHttpError(s.anon.technician.dashboard(), 401);
    await expectHttpError(s.anon.technician.requestPayout(100000), 401);
    const { api: customer } = await s.customer();
    await expectHttpError(customer.technician.profile(), 401);
    await expectHttpError(customer.technician.jobs(), 401);
    await expectHttpError(customer.technician.updateLocation(12.9, 77.6), 401);
  });

  it('returns the seeded technician profile', async () => {
    const me = await tech.technician.profile();
    expect(me).toMatchObject({ id: techId, phone: '9876501234', kycStatus: 'APPROVED', active: true });
  });
});

describe('onboarding', () => {
  let fresh: Api;
  let freshId: string;

  beforeAll(async () => {
    const t = await s.technician('9000000301');
    fresh = t.api;
    freshId = t.id;
  });

  it('starts unapproved with nothing to see and cannot go online', async () => {
    const me = await fresh.technician.profile();
    expect(me).toMatchObject({ id: freshId, name: '', active: false, online: false, bank: null, kycDocuments: [] });
    expect(me.kycStatus).not.toBe('APPROVED');
    await expectHttpError(fresh.technician.setOnline(true), 409, 'NOT_APPROVED');
    expect(await fresh.technician.requests()).toEqual([]);
    expect((await fresh.technician.jobs()).total).toBe(0);
    const d = await fresh.technician.dashboard();
    expect(d).toMatchObject({ jobsToday: [], newRequests: [], pending: 0, upcoming: 0, completed: 0 });
    expect(d.earnings).toMatchObject({ today: 0, week: 0, month: 0, pending: 0, available: 0 });
    await expectHttpError(fresh.technician.requestPayout(100000), 422);
  });

  it('validates and saves the registration', async () => {
    const address = { contactName: 'A', contactPhone: '9000000301', line1: '1 Road', area: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' };
    const e = await expectHttpError(fresh.technician.register({ name: ' ', experienceYears: 2, skills: [], categoryIds: [], serviceAreaIds: [], address }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['categoryIds', 'name', 'serviceAreaIds']);
    await expectHttpError(fresh.technician.register({ name: 'Asha', experienceYears: 2, skills: [], categoryIds: ['cat_nope'], serviceAreaIds: [areaId], address }), 422);
    const t = await fresh.technician.register({ name: ' Asha Rao ', email: 'asha@example.com', experienceYears: 4, skills: ['AC repair'], categoryIds: [categoryId], serviceAreaIds: [areaId], address });
    expect(t).toMatchObject({ name: 'Asha Rao', email: 'asha@example.com', experienceYears: 4, skills: ['AC repair'], categoryIds: [categoryId], serviceAreaIds: [areaId] });
    expect(t.avatarUrl).toBeTruthy();
    expect(t.kycStatus).not.toBe('APPROVED');
  });

  it('updates only the editable profile fields', async () => {
    await expectHttpError(fresh.technician.updateProfile({ name: '  ' }), 422);
    await expectHttpError(fresh.technician.updateProfile({ serviceAreaIds: ['area_nope'] }), 422);
    const sneaky = { name: 'Asha R', skills: ['Wiring', 'Fans'], kycStatus: 'APPROVED', active: true, rating: 5, bank: { accountNumberMasked: 'XXXX0000' } } as never;
    const t = await fresh.technician.updateProfile(sneaky);
    expect(t).toMatchObject({ name: 'Asha R', skills: ['Wiring', 'Fans'], active: false, rating: 0, bank: null, categoryIds: [categoryId] });
    expect(t.kycStatus).not.toBe('APPROVED');
  });

  it('accepts KYC images and PDFs, and refuses other files', async () => {
    const aadhaar = await fresh.technician.uploadKyc('AADHAAR', png());
    expect(aadhaar).toMatchObject({ id: expect.any(String), type: 'AADHAAR', fileName: 'aadhaar.png', status: 'PENDING' });
    expect(Object.keys(aadhaar).sort()).toEqual(['fileName', 'id', 'status', 'type', 'uploadedAt']);
    const pan = await fresh.technician.uploadKyc('PAN', new File([await pdf().arrayBuffer()], 'pan-card.pdf', { type: 'application/pdf' }));
    expect(pan).toMatchObject({ type: 'PAN', fileName: 'pan-card.pdf' });

    await expectHttpError(fresh.technician.uploadKyc('PASSPORT' as never, png()), 422);
    await expectHttpError(fresh.technician.uploadKyc('PHOTO', new Blob(['just text'], { type: 'image/png' })), 422); // bytes are not an image
    await expectHttpError(fresh.technician.uploadKyc('PHOTO', new Blob([PNG], { type: 'application/pdf' })), 422); // declared type disagrees
    await expectHttpError(fresh.technician.uploadKyc('PHOTO', new File([PNG], 'photo.exe', { type: 'image/png' })), 422); // extension disagrees
    await expectHttpError(fresh.technician.uploadKyc('PHOTO', new Blob(['GIF89a........'], { type: 'image/gif' })), 422); // GIF is not accepted
    const fd = new FormData();
    fd.append('type', 'PHOTO');
    expect((await fetch(`${s.baseUrl}/tech/me/kyc`, { method: 'POST', body: fd })).status).toBe(401);

    // Re-uploading a type replaces the earlier document.
    const again = await fresh.technician.uploadKyc('AADHAAR', png());
    const me = await fresh.technician.profile();
    expect(me.kycDocuments.map((d) => d.type).sort()).toEqual(['AADHAAR', 'PAN']);
    expect(me.kycDocuments.find((d) => d.type === 'AADHAAR')?.id).toBe(again.id);

    // The file is recorded privately under an unguessable key; the technician document holds no link to it.
    const { file, stored } = await tx(async (store) => ({ file: await store.files.get(again.id), stored: JSON.stringify(await store.technicians.get(freshId)) }));
    expect(file).toMatchObject({ ownerId: freshId, contentType: 'image/png', purpose: 'kyc:AADHAAR' });
    expect(file?.key).toMatch(new RegExp(`^kyc/${freshId}/[0-9a-f]{32}\\.png$`));
    expect(stored).not.toContain('kyc/');
    expect(stored).not.toContain('/files/');
    expect(await s.built.services.storage.get(file!.key)).toEqual(PNG);
  });

  it('submits KYC only with Aadhaar, PAN and a photo, and only once', async () => {
    await expectHttpError(fresh.technician.submitKyc(), 422);
    await fresh.technician.uploadKyc('PHOTO', png());
    const t = await fresh.technician.submitKyc();
    expect(t.kycStatus).toBe('UNDER_REVIEW');
    await expectHttpError(fresh.technician.submitKyc(), 409, 'ALREADY_SUBMITTED');
    await expectHttpError(tech.technician.submitKyc(), 409, 'ALREADY_APPROVED');
    await expectHttpError(fresh.technician.setOnline(true), 409, 'NOT_APPROVED');
  });

  it('keeps only a masked bank account number', async () => {
    const e = await expectHttpError(fresh.technician.updateBank({ accountHolder: '', accountNumber: '12ab', ifsc: 'bad' }), 422);
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['accountHolder', 'accountNumber', 'ifsc']);
    const bank = await fresh.technician.updateBank({ accountHolder: ' Asha Rao ', accountNumber: '123456789012', ifsc: 'hdfc0001234' });
    expect(bank).toEqual({ accountHolder: 'Asha Rao', accountNumberMasked: 'XXXX9012', ifsc: 'HDFC0001234', verified: false });
    expect((await fresh.technician.profile()).bank).toEqual(bank);
    const stored = await tx(async (store) => JSON.stringify(await store.technicians.get(freshId)));
    expect(stored).not.toContain('123456789012');
  });

  it('refuses a payout without bank details even when money is available', async () => {
    const other = await s.technician('9000000302');
    await tx(async (store) => { await postLedger(store, other.id, { type: 'ADJUSTMENT', description: 'Test credit', amount: 200000 }); });
    const e = await expectHttpError(other.api.technician.requestPayout(100000), 422);
    expect(e.body?.details).toHaveProperty('bank');
  });
});

describe('availability and location', () => {
  it('lets an approved technician go online and offline', async () => {
    expect(await tech.technician.setOnline(true)).toEqual({ online: true });
    expect((await tech.technician.profile()).online).toBe(true);
    expect(await tech.technician.setOnline(false)).toEqual({ online: false });
    expect((await tech.technician.profile()).online).toBe(false);
  });

  it('refuses to go online when deactivated', async () => {
    await tx(async (store) => { (await store.technicians.get(techId))!.active = false; });
    await expectHttpError(tech.technician.setOnline(true), 409, 'NOT_APPROVED');
    await tx(async (store) => { (await store.technicians.get(techId))!.active = true; });
  });

  it('stores a valid position and rejects impossible ones', async () => {
    expect(await tech.technician.updateLocation(12.9716, 77.5946)).toBeUndefined();
    const loc = await tx((store) => store.technicianLocations.get(techId));
    expect(loc).toMatchObject({ lat: 12.9716, lng: 77.5946, updatedAt: expect.any(String) });
    await expectHttpError(tech.technician.updateLocation(95, 77), 422);
    await expectHttpError(tech.technician.updateLocation(12, 181), 422);
    await expectHttpError(tech.technician.updateLocation('12' as never, '77' as never), 422);
    expect(await tx((store) => store.technicianLocations.get(techId))).toMatchObject({ lat: 12.9716, lng: 77.5946 });
  });
});

describe('dashboard and lists', () => {
  it('returns the dashboard in the contract shape', async () => {
    const d = await tech.technician.dashboard();
    expect(Object.keys(d).sort()).toEqual(['completed', 'earnings', 'jobsToday', 'newRequests', 'pending', 'rating', 'upcoming']);
    expect(Object.keys(d.earnings).sort()).toEqual(['available', 'commissionDeducted', 'incentives', 'jobsCompleted', 'month', 'pending', 'today', 'week']);
    expect(d.pending).toBe(d.newRequests.length);
    expect(typeof d.rating).toBe('number');
    for (const b of d.jobsToday) { expect(b.technician?.id).toBe(techId); expect(b).not.toHaveProperty('startOtp'); }
    for (const r of d.newRequests) { expect(r.booking.technician?.id).toBe(techId); expect(r.booking).not.toHaveProperty('startOtp'); }
  });

  it('lists only this technician\'s jobs, filtered and paginated, without the start OTP', async () => {
    const all = await tech.technician.jobs({ pageSize: 200 });
    expect(all.total).toBeGreaterThan(0);
    expect(all.total).toBe(await tx((store) => store.bookings.count({ technicianId: techId })));
    for (const b of all.items) { expect(b.technician?.id).toBe(techId); expect(b).not.toHaveProperty('startOtp'); }

    const completed = await tech.technician.jobs({ status: 'completed', pageSize: 200 });
    expect(completed.items.every((b) => b.status === 'COMPLETED')).toBe(true);
    expect(completed.items.map((b) => b.scheduledStart)).toEqual([...completed.items.map((b) => b.scheduledStart)].sort().reverse());

    const upcoming = await tech.technician.jobs({ status: 'upcoming', pageSize: 200 });
    expect(upcoming.items.every((b) => new Date(b.scheduledStart).getTime() > Date.now() - 1000)).toBe(true);
    const today = await tech.technician.jobs({ status: 'today', pageSize: 200 });
    expect(today.items.every((b) => b.status !== 'CANCELLED')).toBe(true);

    const p1 = await tech.technician.jobs({ page: 1, pageSize: 2 });
    const p2 = await tech.technician.jobs({ page: 2, pageSize: 2 });
    expect(p1).toMatchObject({ page: 1, pageSize: 2, total: all.total });
    expect(p1.items.length).toBe(Math.min(2, all.total));
    expect(p1.items.map((b) => b.id)).toEqual(all.items.slice(0, 2).map((b) => b.id));
    expect(p2.items.map((b) => b.id)).toEqual(all.items.slice(2, 4).map((b) => b.id));
    // The seed must not be changed by listing (responses are detached copies).
    const anyId = all.items[0]!.id;
    expect((await tx((store) => store.bookings.get(anyId)))?.startOtp).toBeTruthy();
  });

  it('pages reviews, notifications and earnings', async () => {
    const reviews = await tech.technician.reviews({ pageSize: 5 });
    expect(reviews).toMatchObject({ page: 1, pageSize: 5 });
    expect(reviews.items.length).toBe(Math.min(5, reviews.total));
    const mine = new Set((await tech.technician.jobs({ pageSize: 200 })).items.map((b) => b.id));
    for (const r of reviews.items) expect(mine.has(r.bookingId)).toBe(true);
    expect(reviews.items.map((r) => r.createdAt)).toEqual([...reviews.items.map((r) => r.createdAt)].sort().reverse());
    const expected = await tx(async (store) => (await store.bookings.find({ technicianId: techId })).filter((b) => b.review).length);
    expect(reviews.total).toBe(expected);

    const notes = await tech.technician.notifications({ pageSize: 3 });
    expect(notes).toMatchObject({ page: 1, pageSize: 3 });
    expect(notes.items.length).toBe(Math.min(3, notes.total));

    expect((await tech.technician.earnings('day')).series).toHaveLength(12);
    expect((await tech.technician.earnings('week')).series).toHaveLength(7);
    expect((await tech.technician.earnings('month')).series).toHaveLength(30);
    expect((await tech.technician.statement('2026-11')).url).toContain('2026-11');
    await expectHttpError(tech.technician.statement('November'), 422);
  });
});

describe('job requests', () => {
  it('declines a request: the booking goes back to CONFIRMED and is no longer visible', async () => {
    const b = await assignedJob(techId, 40);
    const before = await tech.technician.requests();
    const req = before.find((r) => r.booking.id === b.id);
    expect(req).toMatchObject({ id: expect.any(String), expiresAt: expect.any(String), expectedEarnings: expect.any(Number) });
    expect(req!.booking.status).toBe('TECHNICIAN_ASSIGNED');
    expect(req!.booking).not.toHaveProperty('startOtp');
    expect((await tech.technician.dashboard()).newRequests.some((r) => r.id === req!.id)).toBe(true);

    // Another technician cannot answer it.
    const other = await s.technician('9000000303');
    await expectHttpError(other.api.technician.respondRequest(req!.id, true), 404);

    expect(await tech.technician.respondRequest(b.id, false, 'Vehicle broke down')).toBeFalsy(); // by booking id
    const { booking, doc } = await tx(async (store) => ({ booking: await store.bookings.get(b.id), doc: await store.jobRequests.get(req!.id) }));
    expect(booking).toMatchObject({ status: 'CONFIRMED', technician: null });
    expect(booking!.timeline.at(-1)?.note).toContain('Vehicle broke down');
    expect(doc?.status).toBe('DECLINED');
    expect((await tech.technician.requests()).some((r) => r.id === req!.id)).toBe(false);
    await expectHttpError(tech.technician.respondRequest(req!.id, true), 404);
    await expectHttpError(tech.technician.job(b.id), 404);
  });

  it('answers 404 for an unknown request', async () => {
    await expectHttpError(tech.technician.respondRequest('req_missing', true), 404);
  });
});

describe('job lifecycle', () => {
  let job: Booking;
  const photoUrl = (url: string) => url.replace('http://127.0.0.1/api/v1', s.baseUrl);

  it('accepts the request', async () => {
    job = await assignedJob(techId, 45);
    const req = (await tech.technician.requests()).find((r) => r.booking.id === job.id)!;
    const b = await tech.technician.respondRequest(req.id, true);
    expect(b).toMatchObject({ id: job.id, status: 'TECHNICIAN_ACCEPTED' });
    expect(b).not.toHaveProperty('startOtp');
    expect((await tech.technician.requests()).some((r) => r.id === req.id)).toBe(false);
    expect((await tx((store) => store.jobRequests.get(req.id)))?.status).toBe('ACCEPTED');
    await expectHttpError(tech.technician.respondRequest(req.id, true), 404);
    const notes = await tx((store) => store.notifications.find({ owner: job.customer.id }, { limit: 1 }));
    expect(notes[0]?.title).toBe('Technician confirmed');
  });

  it('shows the job with its checklist and no start OTP', async () => {
    const detail = await tech.technician.job(job.id);
    expect(detail).toMatchObject({ id: job.id, reference: job.reference });
    expect(detail).not.toHaveProperty('startOtp');
    expect(detail.checklist.length).toBeGreaterThan(0);
    expect(detail.checklist.every((c) => !c.done)).toBe(true);
    expect((await tech.technician.job(job.reference)).id).toBe(job.id); // by reference
  });

  it('rejects out-of-order steps with 409', async () => {
    await expectHttpError(tech.technician.updateStatus(job.id, 'ARRIVED'), 409, 'INVALID_TRANSITION');
    await expectHttpError(tech.technician.verifyStartOtp(job.id, START_OTP), 409, 'INVALID_TRANSITION');
    await expectHttpError(tech.technician.updateStatus(job.id, 'COMPLETED'), 422, 'CHECKLIST_INCOMPLETE');
    await expectHttpError(tech.technician.updateStatus(job.id, 'CANCELLED' as never), 422);
    await expectHttpError(tech.technician.addExtraWork(job.id, [{ label: 'Pipe', amount: 10000 }]), 409, 'INVALID_TRANSITION');
    await expectHttpError(tech.technician.collectPayment(job.id, 'CASH'), 409, 'INVALID_TRANSITION');
    expect((await tech.technician.job(job.id)).status).toBe('TECHNICIAN_ACCEPTED');
  });

  it('goes on the way and arrives', async () => {
    const onWay = await tech.technician.updateStatus(job.id, 'ON_THE_WAY', { lat: 12.93, lng: 77.61 });
    expect(onWay.status).toBe('ON_THE_WAY');
    expect(onWay).not.toHaveProperty('startOtp');
    expect(await tx((store) => store.technicianLocations.get(techId))).toMatchObject({ lat: 12.93, lng: 77.61 });
    await expectHttpError(tech.technician.updateStatus(job.id, 'ON_THE_WAY'), 409, 'INVALID_TRANSITION');
    await expectHttpError(tech.technician.updateStatus(job.id, 'COMPLETED'), 422, 'CHECKLIST_INCOMPLETE');

    const arrived = await tech.technician.updateStatus(job.id, 'ARRIVED', { lat: 999, lng: 77.61 }); // unusable position is ignored
    expect(arrived.status).toBe('ARRIVED');
    expect(await tx((store) => store.technicianLocations.get(techId))).toMatchObject({ lat: 12.93 });
    // The customer, not the technician, is told the OTP.
    const notes = await tx((store) => store.notifications.find({ owner: job.customer.id }, { limit: 1 }));
    expect(notes[0]?.body).toContain(START_OTP);
    const mine = await tech.technician.notifications({ pageSize: 200 });
    expect(mine.items.some((n) => n.body.includes(START_OTP))).toBe(false);
  });

  it('starts only with the right OTP', async () => {
    const e = await expectHttpError(tech.technician.verifyStartOtp(job.id, '0000'), 422, 'INVALID_OTP');
    expect(e.body?.details).toEqual({ otp: ['Incorrect OTP'] });
    await expectHttpError(tech.technician.verifyStartOtp(job.id, ''), 422, 'INVALID_OTP');
    expect((await tech.technician.job(job.id)).status).toBe('ARRIVED');
    const started = await tech.technician.verifyStartOtp(job.id, ` ${START_OTP} `);
    expect(started.status).toBe('IN_PROGRESS');
    expect(started).not.toHaveProperty('startOtp');
    expect(started.timeline.at(-1)).toMatchObject({ status: 'IN_PROGRESS', note: 'Start OTP verified', actor: { type: 'TECHNICIAN' } });
    await expectHttpError(tech.technician.verifyStartOtp(job.id, START_OTP), 409, 'INVALID_TRANSITION');
  });

  it('ticks the checklist', async () => {
    const detail = await tech.technician.job(job.id);
    const first = detail.checklist[0]!;
    const partial = await tech.technician.checklist(job.id, [{ id: first.id, done: true }, { id: 'chk_unknown', done: true }]);
    expect(partial.find((c) => c.id === first.id)?.done).toBe(true);
    expect(partial.filter((c) => c.done)).toHaveLength(1);
    await expectHttpError(tech.technician.updateStatus(job.id, 'COMPLETED'), 422, 'CHECKLIST_INCOMPLETE');
    const done = await tech.technician.checklist(job.id, detail.checklist.map((c) => ({ id: c.id, done: true })));
    expect(done.every((c) => c.done)).toBe(true);
    expect((await tech.technician.job(job.id)).checklist.every((c) => c.done)).toBe(true);
  });

  it('uploads job photos behind signed links', async () => {
    const { url } = await tech.technician.uploadPhoto(job.id, 'before', png());
    expect(url).toMatch(new RegExp(`/files/jobs/${job.id}/[0-9a-f]{32}\\.png\\?expires=\\d+&sig=[0-9a-f]+$`));
    const res = await fetch(photoUrl(url));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
    expect((await fetch(photoUrl(url).replace(/sig=.*/, 'sig=00'))).status).toBe(403);

    await tech.technician.uploadPhoto(job.id, 'after', new File([PNG], 'done.PNG', { type: 'image/png' }));
    const detail = await tech.technician.job(job.id);
    expect(detail.photos?.before).toEqual([url]);
    expect(detail.photos?.after).toHaveLength(1);
    const file = await tx((store) => store.files.findOne({ key: new URL(url).pathname.replace('/api/v1/files/', '') }));
    expect(file).toMatchObject({ ownerId: techId, purpose: 'job-photo:before', contentType: 'image/png' });

    await expectHttpError(tech.technician.uploadPhoto(job.id, 'during' as never, png()), 422);
    await expectHttpError(tech.technician.uploadPhoto(job.id, 'after', pdf()), 422); // PDFs are for KYC only
    await expectHttpError(tech.technician.uploadPhoto(job.id, 'after', new Blob(['<svg/>'], { type: 'image/png' })), 422);
    expect((await tech.technician.job(job.id)).photos?.after).toHaveLength(1);
  });

  it('proposes extra work for the customer to approve', async () => {
    await expectHttpError(tech.technician.addExtraWork(job.id, []), 422);
    await expectHttpError(tech.technician.addExtraWork(job.id, [{ label: ' ', amount: 100 }]), 422);
    await expectHttpError(tech.technician.addExtraWork(job.id, [{ label: 'Gas', amount: -5 }]), 422);
    const b = await tech.technician.addExtraWork(job.id, [{ label: ' Capacitor ', amount: 45000.4 }]);
    expect(b.extraWork).toEqual([{ label: 'Capacitor', amount: 45000, approvedByCustomer: false }]);
    expect(b.timeline.at(-1)).toMatchObject({ status: 'NOTE', title: 'Extra work proposed', note: 'Capacitor ₹450' });
    expect(b).not.toHaveProperty('startOtp');
  });

  it('reports an issue', async () => {
    await expectHttpError(tech.technician.reportIssue(job.id, ' ', 'x'), 422);
    expect(await tech.technician.reportIssue(job.id, 'Customer unavailable', 'Waited 10 minutes')).toBeUndefined();
    const issues = await tx((store) => store.issues.find({ bookingId: job.id }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ technicianId: techId, reason: 'Customer unavailable', description: 'Waited 10 minutes' });
    expect((await tech.technician.job(job.id)).timeline.at(-1)).toMatchObject({ title: 'Issue reported', note: 'Customer unavailable: Waited 10 minutes' });
  });

  it('collects the payment once', async () => {
    await expectHttpError(tech.technician.collectPayment(job.id, 'CARD' as never), 422);
    const b = await tech.technician.collectPayment(job.id, 'UPI', 'UPI-REF-1');
    expect(b.paymentStatus).toBe('PAID');
    expect(b.timeline.at(-1)?.status).toBe('PAYMENT');
    await expectHttpError(tech.technician.collectPayment(job.id, 'CASH'), 409, 'ALREADY_PAID');
    const txns = await tx((store) => store.transactions.find({ bookingId: job.id }));
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ type: 'PAYMENT', status: 'SUCCESS', method: 'UPI', amount: b.breakdown.total, reference: 'UPI-REF-1', gatewayRef: null });
  });

  it('completes the job and settles the ledger', async () => {
    const before = (await tech.technician.earnings('week')).summary;
    const profileBefore = await tech.technician.profile();
    const done = await tech.technician.updateStatus(job.id, 'COMPLETED');
    expect(done.status).toBe('COMPLETED');
    // PAID because the UPI payment was collected while the job was in progress (above), not because completion marks it paid.
    expect(done.paymentStatus).toBe('PAID');
    expect(done.commission).toBeTruthy();
    const { platform, technician: share } = done.commission!;

    const ledger = await tech.technician.ledger({ pageSize: 2 });
    expect(ledger.items.map((e) => e.type)).toEqual(['COMMISSION', 'CREDIT']);
    expect(ledger.items[0]).toMatchObject({ bookingId: job.id, amount: -platform });
    expect(ledger.items[1]).toMatchObject({ bookingId: job.id, amount: platform + share });
    expect(ledger.items[0]!.balanceAfter).toBe(ledger.items[1]!.balanceAfter - platform);

    const after = (await tech.technician.earnings('week')).summary;
    expect(after.today - before.today).toBe(share);
    expect(after.week - before.week).toBe(share);
    expect(after.available - before.available).toBe(share);
    expect(after.commissionDeducted - before.commissionDeducted).toBe(platform);
    expect((await tech.technician.profile()).jobsCompleted).toBe(profileBefore.jobsCompleted + 1);

    expect((await tx((store) => store.bookings.get(job.id)))?.status).toBe('COMPLETED');
    expect((await tech.technician.jobs({ status: 'completed', pageSize: 200 })).items.some((b) => b.id === job.id)).toBe(true);
    await expectHttpError(tech.technician.updateStatus(job.id, 'COMPLETED'), 409, 'INVALID_TRANSITION');
    await expectHttpError(tech.technician.updateStatus(job.id, 'ON_THE_WAY'), 409, 'INVALID_TRANSITION');
    await expectHttpError(tech.technician.addExtraWork(job.id, [{ label: 'Late', amount: 100 }]), 409, 'INVALID_TRANSITION');
  });
});

describe('isolation', () => {
  it('answers 404 for another technician\'s job on every job route', async () => {
    const other = await tx(async (store) => (await store.bookings.find({ technicianId: { ne: techId } }, { limit: 200 })).find((b) => b.technician && b.technician.id !== techId));
    expect(other).toBeTruthy();
    const id = other!.id;
    const t = tech.technician;
    await expectHttpError(t.job(id), 404);
    await expectHttpError(t.job(other!.reference), 404);
    await expectHttpError(t.updateStatus(id, 'ON_THE_WAY'), 404);
    await expectHttpError(t.verifyStartOtp(id, other!.startOtp ?? '0000'), 404);
    await expectHttpError(t.checklist(id, [{ id: 'chk_1', done: true }]), 404);
    await expectHttpError(t.uploadPhoto(id, 'before', png()), 404);
    await expectHttpError(t.addExtraWork(id, [{ label: 'X', amount: 100 }]), 404);
    await expectHttpError(t.collectPayment(id, 'CASH'), 404);
    await expectHttpError(t.reportIssue(id, 'Reason', ''), 404);
    await expectHttpError(t.respondRequest(id, true), 404);
    await expectHttpError(t.job('bk_does_not_exist'), 404);
    const unchanged = await tx((store) => store.bookings.get(id));
    expect(unchanged).toMatchObject({ status: other!.status, updatedAt: other!.updatedAt });
    expect((await tech.technician.jobs({ pageSize: 200 })).items.some((b) => b.id === id)).toBe(false);
  });
});

describe('ledger and payouts', () => {
  beforeAll(async () => {
    // A known starting point: no open payout request and enough balance to withdraw.
    await tx(async (store) => {
      for (const p of await store.payouts.find({ technicianId: techId, status: ['PENDING', 'APPROVED', 'PROCESSING'] })) { p.status = 'REJECTED'; p.reason = 'Test reset'; }
      await postLedger(store, techId, { type: 'ADJUSTMENT', description: 'Test credit', amount: 300000 });
    });
  });

  it('pages the ledger newest first', async () => {
    const all = await tech.technician.ledger({ pageSize: 200 });
    expect(all.total).toBeGreaterThan(3);
    expect(all.total).toBe(await tx((store) => store.ledger.count({ owner: techId })));
    expect(all.items.map((e) => new Date(e.at).getTime())).toEqual([...all.items.map((e) => new Date(e.at).getTime())].sort((a, b) => b - a));
    expect(all.items[0]).toMatchObject({ type: 'ADJUSTMENT', amount: 300000, description: 'Test credit' });
    const p1 = await tech.technician.ledger({ page: 1, pageSize: 2 });
    const p2 = await tech.technician.ledger({ page: 2, pageSize: 2 });
    expect(p1).toMatchObject({ page: 1, pageSize: 2, total: all.total });
    expect(p1.items.map((e) => e.id)).toEqual(all.items.slice(0, 2).map((e) => e.id));
    expect(p2.items.map((e) => e.id)).toEqual(all.items.slice(2, 4).map((e) => e.id));
    // Another technician's ledger is separate.
    const other = await s.technician('9000000304');
    expect((await other.api.technician.ledger()).total).toBe(0);
    expect((await other.api.technician.payouts()).total).toBe(0);
  });

  it('validates a withdrawal request', async () => {
    const { available } = (await tech.technician.earnings('week')).summary;
    expect(available).toBeGreaterThanOrEqual(300000);
    await expectHttpError(tech.technician.requestPayout(0), 422);
    await expectHttpError(tech.technician.requestPayout(-500), 422);
    await expectHttpError(tech.technician.requestPayout('abc' as never), 422);
    await expectHttpError(tech.technician.requestPayout(undefined as never), 422);
    await expectHttpError(tech.technician.requestPayout(1000), 422); // below the minimum payout
    await expectHttpError(tech.technician.requestPayout(available + 100), 422);
    expect((await tech.technician.earnings('week')).summary.available).toBe(available);
  });

  it('creates one pending payout and locks the amount', async () => {
    const before = (await tech.technician.earnings('week')).summary;
    const total = (await tech.technician.payouts()).total;
    const me = await tech.technician.profile();
    const p = await tech.technician.requestPayout(100000);
    expect(p).toMatchObject({ id: expect.any(String), amount: 100000, status: 'PENDING', processedAt: null, reference: null, bankMasked: me.bank!.accountNumberMasked });
    expect(p.technician).toMatchObject({ id: techId, name: me.name });
    const after = (await tech.technician.earnings('week')).summary;
    expect(after.pending).toBe(before.pending + 100000);
    expect(after.available).toBe(before.available - 100000);
    await expectHttpError(tech.technician.requestPayout(60000), 409, 'PAYOUT_ALREADY_PENDING');

    const list = await tech.technician.payouts({ pageSize: 200 });
    expect(list.total).toBe(total + 1);
    expect(list.items[0]?.id).toBe(p.id);
    expect(list.items.every((x) => x.technician.id === techId)).toBe(true);
    const p1 = await tech.technician.payouts({ page: 1, pageSize: 1 });
    const p2 = await tech.technician.payouts({ page: 2, pageSize: 1 });
    expect(p1).toMatchObject({ page: 1, pageSize: 1, total: list.total });
    expect(p1.items.map((x) => x.id)).toEqual([p.id]);
    expect(p2.items.map((x) => x.id)).toEqual(list.items.slice(1, 2).map((x) => x.id));
  });
});
