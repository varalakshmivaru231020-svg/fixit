import type { AdminUser, Api } from '@fixit/api-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConsoleMailer } from '../src/services';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';

let s: TestServer;
let superAdmin: Api;
let admin: Api; // ADMIN: everything except roles:create/edit/delete
let support: Api; // CUSTOMER_SUPPORT: reviews:view, no reviews:edit, no roles, no settings
let finance: Api; // FINANCE_MANAGER: no reviews, roles or settings permissions
let ops: Api; // OPERATIONS_MANAGER: reviews:view + reviews:edit
let mailer: ConsoleMailer;

beforeAll(async () => {
  s = await startTestServer();
  superAdmin = await s.admin('super_admin');
  admin = await s.admin();
  support = await s.admin('customer_support');
  finance = await s.admin('finance_manager');
  ops = await s.admin('operations_manager');
  mailer = s.built.services.mailer as ConsoleMailer;
});
afterAll(async () => { await s.close(); });

const sql = async <R,>(text: string, params: unknown[] = []) => (await s.built.db.query<R>(text, params)).rows;
const audited = async (entityType: string, action: string, entityId?: string) => {
  const logs = await admin.admin.roles.auditLogs({ entityType, pageSize: 200 });
  return logs.items.some((l) => l.action === action && (entityId === undefined || l.entityId === entityId));
};

/** Invites an admin, completes the emailed set-password link and signs in. */
async function inviteAndSignIn(email: string, role: AdminUser['role'], password = 'Fresh1Password') {
  const user = await superAdmin.admin.roles.inviteUser({ name: 'Invited Person', email, role });
  const mail = mailer.sent.at(-1)!;
  expect(mail.to).toBe(email.toLowerCase());
  const token = /token=([\w-]+)/.exec(mail.body)![1]!;
  await s.anon.auth.adminResetPassword(token, password);
  const { session } = await s.anon.auth.adminLogin(email, password);
  return { user, api: s.client(session.accessToken), token, password, session };
}

describe('admin reviews', () => {
  it('lists reviews with SQL filters and pagination', async () => {
    const page = await support.admin.reviews.list({ pageSize: 5 });
    expect(page).toMatchObject({ page: 1, pageSize: 5 });
    expect(page.items).toHaveLength(5);
    expect(page.total).toBeGreaterThan(5);
    expect(page.items[0]).toMatchObject({ id: expect.any(String), bookingId: expect.any(String), rating: expect.any(Number), customerName: expect.any(String) });
    const page2 = await support.admin.reviews.list({ pageSize: 5, page: 2 });
    expect(page2.items.some((r) => page.items.some((x) => x.id === r.id))).toBe(false);

    const five = await support.admin.reviews.list({ rating: 5, pageSize: 200 });
    expect(five.items.length).toBeGreaterThan(0);
    expect(five.items.every((r) => r.rating === 5)).toBe(true);
    expect(five.total).toBe(five.items.length);
    expect((await support.admin.reviews.list({ rating: 4.5 })).total).toBe(0);

    const [row] = await sql<{ technician_id: string; n: number }>('SELECT b.technician_id, count(*)::int AS n FROM reviews r JOIN bookings b ON b.id = r.booking_id WHERE b.technician_id IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 1');
    expect((await support.admin.reviews.list({ technicianId: row!.technician_id, pageSize: 200 })).total).toBe(row!.n);
    expect((await support.admin.reviews.list({ technicianId: 'tech_nobody' })).total).toBe(0);
  });

  it('guards reviews', async () => {
    await expectHttpError(s.anon.admin.reviews.list(), 401);
    await expectHttpError(finance.admin.reviews.list(), 403);
    const review = (await support.admin.reviews.list()).items[0]!;
    await expectHttpError(support.admin.reviews.reply(review.id, 'Thanks'), 403); // view only
    await expectHttpError(support.admin.reviews.flag(review.id, true), 403);
  });

  it('replies to a review, notifies the customer and audits it', async () => {
    const review = (await ops.admin.reviews.list()).items[0]!;
    await expectHttpError(ops.admin.reviews.reply(review.id, '   '), 422, 'VALIDATION_ERROR');
    await expectHttpError(ops.admin.reviews.reply('rev_nope', 'Hello'), 404);
    const updated = await ops.admin.reviews.reply(review.id, '  Thank you for the feedback  ');
    expect(updated).toMatchObject({ id: review.id, reply: 'Thank you for the feedback' });
    const [n] = await sql<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE doc->>'title' = 'FixiT replied to your review'`);
    expect(n!.n).toBe(1);
    expect(await audited('Review', 'review.reply', review.id)).toBe(true);
  });

  it('flags and unflags a review', async () => {
    const review = (await ops.admin.reviews.list({ flagged: false })).items[0]!;
    expect((await ops.admin.reviews.flag(review.id, true)).flagged).toBe(true);
    const flagged = await ops.admin.reviews.list({ flagged: true, pageSize: 200 });
    expect(flagged.items.some((r) => r.id === review.id)).toBe(true);
    expect(flagged.items.every((r) => r.flagged)).toBe(true);
    expect((await ops.admin.reviews.flag(review.id, false)).flagged).toBe(false);
    expect(await audited('Review', 'review.flag', review.id)).toBe(true);
    expect(await audited('Review', 'review.unflag', review.id)).toBe(true);
  });
});

describe('admin complaints', () => {
  it('lists and filters complaints', async () => {
    const all = await support.admin.reviews.complaints();
    expect(all.total).toBeGreaterThan(0);
    expect(all.items[0]).toMatchObject({ id: expect.any(String), bookingId: expect.any(String), customer: { id: expect.any(String) }, status: expect.any(String) });
    const open = await support.admin.reviews.complaints({ status: 'OPEN' });
    expect(open.total).toBeGreaterThan(0);
    expect(open.items.every((c) => c.status === 'OPEN')).toBe(true);
    await expectHttpError(s.anon.admin.reviews.complaints(), 401);
    await expectHttpError(finance.admin.reviews.complaints(), 403);
  });

  it('updates a complaint with the state rules', async () => {
    const c = (await ops.admin.reviews.complaints({ status: 'OPEN' })).items[0]!;
    await expectHttpError(support.admin.reviews.updateComplaint(c.id, 'INVESTIGATING'), 403);
    await expectHttpError(ops.admin.reviews.updateComplaint(c.id, 'ESCALATED' as never), 422, 'VALIDATION_ERROR');
    const e = await expectHttpError(ops.admin.reviews.updateComplaint(c.id, 'RESOLVED'), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.resolution).toBeTruthy();
    await expectHttpError(ops.admin.reviews.updateComplaint('cmp_nope', 'OPEN'), 404);
    expect((await ops.admin.reviews.updateComplaint(c.id, 'INVESTIGATING')).status).toBe('INVESTIGATING');
    expect(await ops.admin.reviews.updateComplaint(c.id, 'RESOLVED', 'Refund issued')).toMatchObject({ id: c.id, status: 'RESOLVED', resolution: 'Refund issued' });
    expect(await audited('Complaint', 'complaint.update', c.id)).toBe(true);
  });
});

describe('admin support tickets', () => {
  it('is open to roles that can see the support page (reviews:view)', async () => {
    const page = await support.admin.reviews.tickets({ status: 'OPEN' });
    expect(page.total).toBeGreaterThan(0);
    expect(page.items.every((t) => t.status === 'OPEN')).toBe(true);
    expect(page.items[0]).toMatchObject({ id: expect.any(String), subject: expect.any(String), customer: { id: expect.any(String) }, messages: expect.any(Array) });
    const high = await s.raw('GET', '/admin/support/tickets?priority=HIGH&pageSize=100', { token: (await s.anon.auth.adminLogin('customer_support@fixit.in', SEED.adminPassword)).session.accessToken });
    const body = await high.json() as { items: { priority: string }[] };
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((t) => t.priority === 'HIGH')).toBe(true);
    await expectHttpError(s.anon.admin.reviews.tickets(), 401);
    await expectHttpError(finance.admin.reviews.tickets(), 403); // has no reviews:view
  });

  it('replies to a ticket, moves it on and notifies the customer', async () => {
    const t = (await support.admin.reviews.tickets({ status: 'OPEN' })).items[0]!;
    await expectHttpError(support.admin.reviews.replyTicket(t.id, ''), 422, 'VALIDATION_ERROR');
    await expectHttpError(support.admin.reviews.replyTicket(t.id, 'Hi', 'PARKED' as never), 422, 'VALIDATION_ERROR');
    await expectHttpError(support.admin.reviews.replyTicket('tkt_nope', 'Hi'), 404);
    await expectHttpError(finance.admin.reviews.replyTicket(t.id, 'Hi'), 403);

    const replied = await support.admin.reviews.replyTicket(t.id, ' We are on it ');
    expect(replied.status).toBe('IN_PROGRESS');
    expect(replied.messages).toHaveLength(t.messages.length + 1);
    expect(replied.messages.at(-1)).toMatchObject({ from: 'AGENT', body: 'We are on it' });
    expect(new Date(replied.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(t.updatedAt).getTime());
    const closed = await support.admin.reviews.replyTicket(t.id, 'Resolved now', 'RESOLVED');
    expect(closed.status).toBe('RESOLVED');
    const [n] = await sql<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE owner_id = $1 AND doc->>'link' = $2`, [t.customer.id, `/support/${t.id}`]);
    expect(n!.n).toBe(2);
    expect(await audited('SupportTicket', 'ticket.reply', t.id)).toBe(true);
  });
});

describe('roles', () => {
  it('lists the role matrix with user counts', async () => {
    const roles = await admin.admin.roles.list();
    expect(roles.map((r) => r.role)).toEqual(['SUPER_ADMIN', 'ADMIN', 'OPERATIONS_MANAGER', 'BOOKING_MANAGER', 'TECHNICIAN_MANAGER', 'FINANCE_MANAGER', 'CUSTOMER_SUPPORT']);
    expect(roles[0]).toMatchObject({ system: true, label: expect.any(String), description: expect.any(String), usersCount: 1 });
    expect(roles.every((r) => Array.isArray(r.permissions) && r.usersCount >= 1)).toBe(true);
    await expectHttpError(s.anon.admin.roles.list(), 401);
    await expectHttpError(finance.admin.roles.list(), 403);
  });

  it('updates a role and propagates the permissions to its users', async () => {
    const tm = await s.admin('technician_manager');
    await expectHttpError(tm.admin.coupons.list(), 403);
    const before = (await superAdmin.admin.roles.list()).find((r) => r.role === 'TECHNICIAN_MANAGER')!;
    const def = await superAdmin.admin.roles.update('TECHNICIAN_MANAGER', [...before.permissions, 'coupons:view', 'coupons:view']);
    expect(def.role).toBe('TECHNICIAN_MANAGER');
    expect(def.permissions.filter((p) => p === 'coupons:view')).toHaveLength(1);
    expect(def.usersCount).toBe(1);
    expect(((await tm.auth.me()) as AdminUser).permissions).toContain('coupons:view');
    expect((await tm.admin.coupons.list()).total).toBeGreaterThan(0);
    await superAdmin.admin.roles.update('TECHNICIAN_MANAGER', before.permissions);
    await expectHttpError(tm.admin.coupons.list(), 403);
    expect(await audited('Role', 'role.update', 'TECHNICIAN_MANAGER')).toBe(true);
  });

  it('refuses system roles, unknown roles and permissions, and callers without roles:edit', async () => {
    await expectHttpError(superAdmin.admin.roles.update('SUPER_ADMIN', ['dashboard:view']), 409, 'SYSTEM_ROLE');
    await expectHttpError(superAdmin.admin.roles.update('JANITOR' as never, ['dashboard:view']), 404);
    await expectHttpError(superAdmin.admin.roles.update('ADMIN', ['everything:all' as never]), 422, 'VALIDATION_ERROR');
    await expectHttpError(superAdmin.admin.roles.update('ADMIN', 'dashboard:view' as never), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.roles.update('CUSTOMER_SUPPORT', ['dashboard:view']), 403);
    await expectHttpError(s.anon.admin.roles.update('CUSTOMER_SUPPORT', ['dashboard:view']), 401);
  });
});

describe('admin users', () => {
  it('lists users without credentials', async () => {
    const page = await admin.admin.roles.users({ pageSize: 50 });
    expect(page.total).toBeGreaterThanOrEqual(7);
    expect(page.items[0]).toMatchObject({ id: expect.any(String), email: expect.any(String), role: expect.any(String), permissions: expect.any(Array), status: 'ACTIVE', mfaEnabled: expect.any(Boolean) });
    expect(JSON.stringify(page)).not.toMatch(/password|scrypt/i);
    expect((await admin.admin.roles.users({ q: 'finance_manager@' })).total).toBe(1);
    await expectHttpError(s.anon.admin.roles.users(), 401);
    await expectHttpError(support.admin.roles.users(), 403);
  });

  it('invites a user with real credentials set through an emailed single-use link', async () => {
    const sentBefore = mailer.sent.length;
    const { user, api, token } = await inviteAndSignIn('New.Hire@Fixit.in', 'BOOKING_MANAGER');
    expect(user).toMatchObject({ name: 'Invited Person', email: 'new.hire@fixit.in', role: 'BOOKING_MANAGER', status: 'ACTIVE', mfaEnabled: false, lastLoginAt: null, avatarUrl: null });
    expect(user.permissions).toEqual((await admin.admin.roles.list()).find((r) => r.role === 'BOOKING_MANAGER')!.permissions);
    expect(Object.keys(user).sort()).toEqual(['avatarUrl', 'email', 'id', 'lastLoginAt', 'mfaEnabled', 'name', 'permissions', 'role', 'status']);
    expect(mailer.sent.length).toBe(sentBefore + 1);
    expect(mailer.sent.at(-1)!.body).not.toMatch(/password:/i);

    // The stored hash is scrypt and the invite link cannot be reused.
    const [cred] = await sql<{ doc: { passwordHash: string } }>('SELECT doc FROM admin_credentials WHERE id = $1', [user.id]);
    expect(cred!.doc.passwordHash).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
    await expectHttpError(s.anon.auth.adminResetPassword(token, 'Another1Password'), 422, 'INVALID_TOKEN');
    expect(await api.auth.me()).toMatchObject({ id: user.id });
    expect((await api.admin.catalogue.categories()).length).toBeGreaterThan(0);
    await expectHttpError(api.admin.roles.users(), 403);
    expect(await audited('AdminUser', 'user.invite', user.id)).toBe(true);
    const logs = await admin.admin.roles.auditLogs({ entityType: 'AdminUser', pageSize: 200 });
    expect(JSON.stringify(logs)).not.toContain(token);
  });

  it('validates invitations', async () => {
    const e = await expectHttpError(superAdmin.admin.roles.inviteUser({ name: '', email: 'nope', role: 'BOSS' as never }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['email', 'name', 'role']);
    const dup = await expectHttpError(superAdmin.admin.roles.inviteUser({ name: 'Dup', email: 'ADMIN@fixit.in', role: 'ADMIN' }), 409, 'DUPLICATE_EMAIL');
    expect(dup.body?.details?.email).toBeTruthy();
    await expectHttpError(admin.admin.roles.inviteUser({ name: 'X', email: 'x@fixit.in', role: 'ADMIN' }), 403); // ADMIN has no roles:create
    await expectHttpError(s.anon.admin.roles.inviteUser({ name: 'X', email: 'x@fixit.in', role: 'ADMIN' }), 401);
  });

  it('refuses self-deactivation and self-demotion', async () => {
    const me = (await superAdmin.auth.me()) as AdminUser;
    await expectHttpError(superAdmin.admin.roles.updateUser(me.id, { status: 'INACTIVE' }), 409, 'SELF_MODIFY');
    await expectHttpError(superAdmin.admin.roles.updateUser(me.id, { role: 'ADMIN' }), 409, 'SELF_MODIFY');
    expect(await superAdmin.admin.roles.updateUser(me.id, { name: 'Renamed Super' })).toMatchObject({ id: me.id, name: 'Renamed Super', role: 'SUPER_ADMIN', status: 'ACTIVE' });
    expect(await superAdmin.auth.me()).toMatchObject({ name: 'Renamed Super' });
  });

  it('revokes sessions when a user is deactivated, and lets them back in after reactivation', async () => {
    const { user, api, password, session } = await inviteAndSignIn('leaver@fixit.in', 'CUSTOMER_SUPPORT');
    expect(await api.auth.me()).toMatchObject({ id: user.id });
    const off = await superAdmin.admin.roles.updateUser(user.id, { status: 'INACTIVE' });
    expect(off).toMatchObject({ id: user.id, status: 'INACTIVE' });
    await expectHttpError(api.auth.me(), 401);
    await expectHttpError(api.admin.reviews.list(), 401);
    await expectHttpError(s.anon.auth.refresh(session.refreshToken), 401);
    await expectHttpError(s.anon.auth.adminLogin('leaver@fixit.in', password), 403, 'ACCOUNT_DISABLED');

    await superAdmin.admin.roles.updateUser(user.id, { status: 'ACTIVE' });
    await expectHttpError(api.auth.me(), 401); // the old session stays dead
    const again = await s.anon.auth.adminLogin('leaver@fixit.in', password);
    expect(again.user.status).toBe('ACTIVE');
    expect(await audited('AdminUser', 'user.update', user.id)).toBe(true);
  });

  it('changing a role swaps the permissions and ends existing sessions', async () => {
    const { user, api, password } = await inviteAndSignIn('mover@fixit.in', 'CUSTOMER_SUPPORT');
    await expectHttpError(api.admin.pricing.commissionRules(), 403);
    const moved = await superAdmin.admin.roles.updateUser(user.id, { role: 'FINANCE_MANAGER' });
    expect(moved.role).toBe('FINANCE_MANAGER');
    expect(moved.permissions).toEqual((await admin.admin.roles.list()).find((r) => r.role === 'FINANCE_MANAGER')!.permissions);
    await expectHttpError(api.auth.me(), 401);
    const fresh = s.client((await s.anon.auth.adminLogin('mover@fixit.in', password)).session.accessToken);
    expect((await fresh.admin.pricing.commissionRules()).length).toBeGreaterThan(0);
    await expectHttpError(fresh.admin.reviews.list(), 403);
    // Same role again is not a change: the session survives.
    await superAdmin.admin.roles.updateUser(user.id, { role: 'FINANCE_MANAGER', name: 'Mover Renamed' });
    expect(await fresh.auth.me()).toMatchObject({ name: 'Mover Renamed' });
  });

  it('validates updates and protects Super admin accounts', async () => {
    const users = (await admin.admin.roles.users({ pageSize: 100 })).items;
    const target = users.find((u) => u.role === 'BOOKING_MANAGER')!;
    const superUser = users.find((u) => u.email === 'super_admin@fixit.in')!;
    await expectHttpError(superAdmin.admin.roles.updateUser(target.id, { role: 'BOSS' as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(superAdmin.admin.roles.updateUser(target.id, { status: 'BANNED' as never }), 422, 'VALIDATION_ERROR');
    await expectHttpError(superAdmin.admin.roles.updateUser(target.id, { name: ' ' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(superAdmin.admin.roles.updateUser('adm_nope', { name: 'X' }), 404);
    await expectHttpError(admin.admin.roles.updateUser(target.id, { name: 'X' }), 403); // no roles:edit
    await expectHttpError(s.anon.admin.roles.updateUser(target.id, { name: 'X' }), 401);

    // Even with roles:create and roles:edit, a non-super admin cannot touch or mint Super admins.
    const adminRole = (await superAdmin.admin.roles.list()).find((r) => r.role === 'ADMIN')!;
    await superAdmin.admin.roles.update('ADMIN', [...adminRole.permissions, 'roles:edit', 'roles:create']);
    try {
      await expectHttpError(admin.admin.roles.updateUser(superUser.id, { status: 'INACTIVE' }), 409, 'LAST_SUPER_ADMIN');
      await expectHttpError(admin.admin.roles.updateUser(superUser.id, { role: 'ADMIN' }), 409, 'LAST_SUPER_ADMIN');
      await expectHttpError(admin.admin.roles.updateUser(superUser.id, { name: 'Hijacked' }), 403);
      await expectHttpError(admin.admin.roles.updateUser(target.id, { role: 'SUPER_ADMIN' }), 403);
      await expectHttpError(admin.admin.roles.inviteUser({ name: 'Sneaky', email: 'sneaky@fixit.in', role: 'SUPER_ADMIN' }), 403);
      expect((await admin.admin.roles.updateUser(target.id, { name: 'Booking Lead' })).name).toBe('Booking Lead');
    } finally {
      await superAdmin.admin.roles.update('ADMIN', adminRole.permissions);
    }

    // With a second Super admin, one of them can be demoted by the other.
    const second = await inviteAndSignIn('second.super@fixit.in', 'SUPER_ADMIN');
    expect((await second.api.admin.roles.updateUser(second.user.id, { name: 'Second Super' })).role).toBe('SUPER_ADMIN');
    expect((await superAdmin.admin.roles.updateUser(second.user.id, { role: 'ADMIN' })).role).toBe('ADMIN');
    await expectHttpError(second.api.auth.me(), 401);
  });
});

describe('audit logs', () => {
  it('is guarded by roles:view, the permission of the audit page', async () => {
    expect((await admin.admin.roles.auditLogs()).total).toBeGreaterThan(0);
    await expectHttpError(s.anon.admin.roles.auditLogs(), 401);
    await expectHttpError(finance.admin.roles.auditLogs(), 403);
    await expectHttpError(support.admin.roles.auditLogs(), 403);
  });

  it('filters by actor, entity type and date, newest first, with pagination', async () => {
    const me = (await admin.auth.me()) as AdminUser;
    const banner = await admin.admin.banners.create({ title: 'Audit me', imageUrl: 'https://example.com/a.jpg', actionType: 'NONE', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), active: true, displayOrder: 99 });
    const mine = await admin.admin.roles.auditLogs({ actorId: me.id, entityType: 'Banner' });
    expect(mine.items[0]).toMatchObject({ action: 'banner.create', entityType: 'Banner', entityId: banner.id, actor: { id: me.id, name: me.name, role: 'ADMIN' }, summary: 'Created banner "Audit me"' });
    expect(mine.items[0]!.ip).toBeTruthy();
    expect(mine.items.every((l) => l.actor.id === me.id && l.entityType === 'Banner')).toBe(true);

    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect((await admin.admin.roles.auditLogs({ entityType: 'Banner', from: day, to: day })).items.some((l) => l.entityId === banner.id)).toBe(true);
    expect((await admin.admin.roles.auditLogs({ from: '2001-01-01', to: '2001-01-31' })).total).toBe(0);
    expect((await admin.admin.roles.auditLogs({ actorId: 'adm_nobody' })).total).toBe(0);

    const p1 = await admin.admin.roles.auditLogs({ pageSize: 3 });
    const p2 = await admin.admin.roles.auditLogs({ pageSize: 3, page: 2 });
    expect(p1.items).toHaveLength(3);
    expect(p1.total).toBeGreaterThan(3);
    expect(p2.items.some((l) => p1.items.some((x) => x.id === l.id))).toBe(false);
    expect((await admin.admin.roles.auditLogs({ q: 'Audit me' })).items.some((l) => l.entityId === banner.id)).toBe(true);
  });
});

describe('settings', () => {
  it('reads settings and guards them', async () => {
    const settings = await admin.admin.settings.get();
    expect(Object.keys(settings).sort()).toEqual(['booking', 'business', 'commission', 'integrations', 'legal', 'notificationTemplates', 'taxes']);
    await expectHttpError(s.anon.admin.settings.get(), 401);
    await expectHttpError(support.admin.settings.get(), 403);
    await expectHttpError(support.admin.settings.update('business', { name: 'X' }), 403);
    await expectHttpError(s.anon.admin.settings.update('business', { name: 'X' }), 401);
  });

  it('updates each kind of section and audits it', async () => {
    const before = await admin.admin.settings.get();
    const afterBusiness = await admin.admin.settings.update('business', { name: 'FixiT Home Services', hacked: true, supportPhone: undefined });
    expect(afterBusiness.business).toMatchObject({ ...before.business, name: 'FixiT Home Services' });
    expect(afterBusiness.business).not.toHaveProperty('hacked');
    expect(afterBusiness.booking).toEqual(before.booking);

    const afterBooking = await admin.admin.settings.update('booking', { operatingHours: { end: '21:00' }, autoAssign: !before.booking.autoAssign });
    expect(afterBooking.booking.operatingHours).toEqual({ start: before.booking.operatingHours.start, end: '21:00' });
    expect(afterBooking.booking.autoAssign).toBe(!before.booking.autoAssign);
    expect(afterBooking.booking.slotDurationMinutes).toBe(before.booking.slotDurationMinutes);

    const templates = before.notificationTemplates.map((t, i) => ({ ...t, enabled: i !== 0 }));
    const afterTemplates = await admin.admin.settings.update('notificationTemplates', templates);
    expect(afterTemplates.notificationTemplates).toEqual(templates);

    expect((await admin.admin.settings.update('legal', { refundPolicy: 'Refunds within 7 days.' })).legal.refundPolicy).toBe('Refunds within 7 days.');
    expect((await admin.admin.settings.update('integrations', { paymentGateway: 'RAZORPAY', mapsEnabled: false })).integrations.mapsEnabled).toBe(false);
    expect((await admin.admin.settings.update('taxes', { defaultRatePercent: 12 })).taxes.defaultRatePercent).toBe(12);
    expect(await admin.admin.settings.get()).toMatchObject({ business: { name: 'FixiT Home Services' }, taxes: { defaultRatePercent: 12 } });
    for (const section of ['business', 'booking', 'notificationTemplates', 'legal']) expect(await audited('Settings', 'settings.update', section)).toBe(true);
  });

  it('keeps the global commission rule in step with the default rate', async () => {
    const out = await admin.admin.settings.update('commission', { defaultRatePercent: 21 });
    expect(out.commission.defaultRatePercent).toBe(21);
    expect((await admin.admin.pricing.commissionRules()).find((r) => r.id === 'cr_global')?.ratePercent).toBe(21);
  });

  it('validates settings', async () => {
    await expectHttpError(admin.admin.settings.update('nothing' as never, {}), 404);
    await expectHttpError(admin.admin.settings.update('business', []), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.update('business', { name: 42 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.update('notificationTemplates', { key: 'x' }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.update('notificationTemplates', [{ key: 'x', label: 'X', channels: ['FAX'], enabled: true }]), 422, 'VALIDATION_ERROR');
    const e = await expectHttpError(admin.admin.settings.update('booking', { slotDurationMinutes: 5, cancellationFeePercent: 150, operatingHours: { start: '20:00', end: '08:00' } }), 422, 'VALIDATION_ERROR');
    expect(Object.keys(e.body?.details ?? {}).sort()).toEqual(['cancellationFeePercent', 'operatingHours', 'slotDurationMinutes']);
    await expectHttpError(admin.admin.settings.update('commission', { defaultRatePercent: 120 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.update('commission', { minPayout: -1 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.update('taxes', { defaultRatePercent: 101 }), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.update('integrations', { paymentGateway: 'CASHAPP' }), 422, 'VALIDATION_ERROR');
  });
});

describe('integration secrets', () => {
  const SECRET = 'whsec_live_9f8e7d6c5b4a_do_not_leak';

  it('reports which keys are configured without any values', async () => {
    const status = await admin.admin.settings.integrationStatus();
    expect(status.map((x) => x.key)).toEqual(['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'MSG91_AUTH_KEY', 'FCM_SERVER_KEY', 'GOOGLE_MAPS_API_KEY', 'SMTP_PASSWORD']);
    expect(status.find((x) => x.key === 'RAZORPAY_KEY_ID')).toMatchObject({ label: 'Razorpay key ID', configured: true });
    expect(status.find((x) => x.key === 'RAZORPAY_WEBHOOK_SECRET')).toEqual({ key: 'RAZORPAY_WEBHOOK_SECRET', label: 'Razorpay webhook secret', configured: false });
    for (const row of status) expect(Object.keys(row).every((k) => ['key', 'label', 'configured', 'lastTestedAt'].includes(k))).toBe(true);
    await expectHttpError(s.anon.admin.settings.integrationStatus(), 401);
    await expectHttpError(support.admin.settings.integrationStatus(), 403);
  });

  it('sets a secret write-only: never echoed, never stored', async () => {
    const res = await s.raw('PUT', '/admin/settings/integrations/RAZORPAY_WEBHOOK_SECRET', { token: (await s.anon.auth.adminLogin('admin@fixit.in', SEED.adminPassword)).session.accessToken, body: { value: SECRET } });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect((await admin.admin.settings.integrationStatus()).find((x) => x.key === 'RAZORPAY_WEBHOOK_SECRET')).toEqual({ key: 'RAZORPAY_WEBHOOK_SECRET', label: 'Razorpay webhook secret', configured: true });

    const visible = JSON.stringify([await admin.admin.settings.get(), await admin.admin.settings.integrationStatus(), await admin.admin.roles.auditLogs({ entityType: 'Settings', pageSize: 200 })]);
    expect(visible).not.toContain(SECRET);
    for (const table of ['kv', 'audit_logs', 'idempotency_keys']) {
      const rows = await sql<{ t: string }>(`SELECT row_to_json(x)::text AS t FROM ${table} x`);
      expect(rows.some((r) => r.t.includes(SECRET))).toBe(false);
    }
    expect(await audited('Settings', 'settings.secret', 'RAZORPAY_WEBHOOK_SECRET')).toBe(true);
  });

  it('validates and guards secret writes', async () => {
    await expectHttpError(admin.admin.settings.setSecret('RAZORPAY_KEY_ID', '  '), 422, 'VALIDATION_ERROR');
    await expectHttpError(admin.admin.settings.setSecret('NOT_A_KEY', 'value'), 404);
    await expectHttpError(support.admin.settings.setSecret('RAZORPAY_KEY_ID', 'value'), 403);
    await expectHttpError(s.anon.admin.settings.setSecret('RAZORPAY_KEY_ID', 'value'), 401);
  });

  it('tests an integration only when it is configured', async () => {
    expect(await admin.admin.settings.testIntegration('SMTP_PASSWORD')).toMatchObject({ ok: false, message: 'SMTP password is not configured yet' });
    expect((await admin.admin.settings.integrationStatus()).find((x) => x.key === 'SMTP_PASSWORD')?.lastTestedAt).toBeUndefined();
    await admin.admin.settings.setSecret('SMTP_PASSWORD', 'smtp-pass-123');
    const out = await admin.admin.settings.testIntegration('SMTP_PASSWORD');
    expect(out.ok).toBe(true);
    expect(out.message).not.toContain('smtp-pass-123');
    expect((await admin.admin.settings.integrationStatus()).find((x) => x.key === 'SMTP_PASSWORD')?.lastTestedAt).toBeTruthy();
    expect(await audited('Settings', 'settings.test', 'SMTP_PASSWORD')).toBe(true);
    await expectHttpError(admin.admin.settings.testIntegration('NOT_A_KEY'), 404);
    await expectHttpError(support.admin.settings.testIntegration('SMTP_PASSWORD'), 403);
    await expectHttpError(s.anon.admin.settings.testIntegration('SMTP_PASSWORD'), 401);
  });
});
