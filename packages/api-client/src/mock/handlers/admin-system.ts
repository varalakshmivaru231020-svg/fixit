/**
 * Admin: reviews, complaints, support tickets, roles & users, audit logs, settings & integrations.
 */
import type { AdminRole, AdminUser, AppSettings, Complaint, Permission, SupportTicket } from '../../types';
import { db } from '../db';
import { audit, notify, requireAdmin } from '../domain/auth';
import { ROLE_PERMISSIONS } from '../seed/users';
import { conflict, inRange, notFound, paginate, route, uid, validation } from '../util';

const ROLES: AdminRole[] = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS_MANAGER', 'BOOKING_MANAGER', 'TECHNICIAN_MANAGER', 'FINANCE_MANAGER', 'CUSTOMER_SUPPORT'];
const PERMISSION_RE = /^(dashboard|bookings|customers|technicians|services|pricing|coupons|banners|payments|payouts|products|orders|reviews|reports|roles|settings):(view|create|edit|delete|approve|export)$/;

export const INTEGRATION_KEYS: { key: string; label: string }[] = [
  { key: 'RAZORPAY_KEY_ID', label: 'Razorpay key ID' }, { key: 'RAZORPAY_KEY_SECRET', label: 'Razorpay key secret' }, { key: 'RAZORPAY_WEBHOOK_SECRET', label: 'Razorpay webhook secret' },
  { key: 'MSG91_AUTH_KEY', label: 'MSG91 SMS auth key' }, { key: 'FCM_SERVER_KEY', label: 'Firebase Cloud Messaging server key' }, { key: 'GOOGLE_MAPS_API_KEY', label: 'Google Maps API key' }, { key: 'SMTP_PASSWORD', label: 'SMTP password' },
];

export const adminReviewHandlers = [
  route('get', '/admin/reviews', (ctx) => {
    requireAdmin(ctx, 'reviews:view');
    let list = db.reviews;
    const rating = ctx.queryNum('rating'); if (rating !== undefined) list = list.filter((r) => r.rating === rating);
    const flagged = ctx.queryBool('flagged'); if (flagged !== undefined) list = list.filter((r) => !!r.flagged === flagged);
    const tid = ctx.query('technicianId'); if (tid) list = list.filter((r) => db.bookings.find((b) => b.id === r.bookingId)?.technician?.id === tid);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/reviews/:id/reply', async (ctx) => {
    const u = requireAdmin(ctx, 'reviews:edit');
    const r = db.reviews.find((x) => x.id === ctx.param('id'));
    if (!r) notFound('Review');
    const { reply } = await ctx.body<{ reply?: string }>();
    if (!reply?.trim()) validation('Reply cannot be empty', { reply: ['Required'] });
    r.reply = reply.trim();
    const b = db.bookings.find((x) => x.id === r.bookingId);
    if (b) notify(b.customer.id, { title: 'FixiT replied to your review', body: r.reply, type: 'BOOKING', link: `/bookings/${b.id}` });
    audit(u, 'review.reply', 'Review', r.id, `Replied to review on ${b?.reference ?? r.bookingId}`);
    return r;
  }),
  route('post', '/admin/reviews/:id/flag', async (ctx) => {
    const u = requireAdmin(ctx, 'reviews:edit');
    const r = db.reviews.find((x) => x.id === ctx.param('id'));
    if (!r) notFound('Review');
    const { flagged } = await ctx.body<{ flagged?: boolean }>();
    r.flagged = !!flagged;
    audit(u, flagged ? 'review.flag' : 'review.unflag', 'Review', r.id, `${flagged ? 'Flagged' : 'Unflagged'} review ${r.id}`);
    return r;
  }),
  route('get', '/admin/complaints', (ctx) => {
    requireAdmin(ctx, 'reviews:view');
    let list = db.complaints;
    const status = ctx.query('status'); if (status) list = list.filter((c) => c.status === status);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/complaints/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'reviews:edit');
    const c = db.complaints.find((x) => x.id === ctx.param('id'));
    if (!c) notFound('Complaint');
    const { status, resolution } = await ctx.body<{ status?: Complaint['status']; resolution?: string }>();
    if (!status || !['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'].includes(status)) validation('Invalid status', { status: ['Invalid'] });
    if ((status === 'RESOLVED' || status === 'DISMISSED') && !resolution?.trim()) validation('Add a resolution note', { resolution: ['Required'] });
    c.status = status; if (resolution !== undefined) c.resolution = resolution;
    audit(u, 'complaint.update', 'Complaint', c.id, `Complaint on ${db.bookings.find((b) => b.id === c.bookingId)?.reference ?? c.bookingId} marked ${status}`);
    return c;
  }),
  route('get', '/admin/support/tickets', (ctx) => {
    requireAdmin(ctx, 'customers:view');
    let list = db.tickets;
    const status = ctx.query('status'); if (status) list = list.filter((t) => t.status === status);
    const priority = ctx.query('priority'); if (priority) list = list.filter((t) => t.priority === priority);
    return paginate(list, ctx.url);
  }),
  route('post', '/admin/support/tickets/:id/messages', async (ctx) => {
    const u = requireAdmin(ctx, 'customers:view');
    const t = db.tickets.find((x) => x.id === ctx.param('id'));
    if (!t) notFound('Ticket');
    const { message, status } = await ctx.body<{ message?: string; status?: SupportTicket['status'] }>();
    if (!message?.trim()) validation('Message cannot be empty', { message: ['Required'] });
    const now = new Date().toISOString();
    t.messages.push({ id: uid('tm'), from: 'AGENT', body: message.trim(), at: now });
    t.updatedAt = now;
    t.status = status ?? (t.status === 'OPEN' ? 'IN_PROGRESS' : t.status);
    notify(t.customer.id, { title: `Update on "${t.subject}"`, body: message.trim(), type: 'SYSTEM', link: `/support/${t.id}` });
    audit(u, 'ticket.reply', 'SupportTicket', t.id, `Replied to ticket "${t.subject}"`);
    return t;
  }),
];

export const adminRoleHandlers = [
  route('get', '/admin/roles', (ctx) => { requireAdmin(ctx, 'roles:view'); for (const r of db.roles) r.usersCount = db.adminUsers.filter((u) => u.role === r.role).length; return db.roles; }),
  route('put', '/admin/roles/:role', async (ctx) => {
    const u = requireAdmin(ctx, 'roles:edit');
    const role = ctx.param('role') as AdminRole;
    const def = db.roles.find((r) => r.role === role);
    if (!def) notFound('Role');
    if (def.system) conflict('SYSTEM_ROLE', 'The Super admin role cannot be modified');
    const { permissions } = await ctx.body<{ permissions?: Permission[] }>();
    if (!Array.isArray(permissions) || permissions.some((p) => !PERMISSION_RE.test(p))) validation('Invalid permission list', { permissions: ['Unknown permission'] });
    def.permissions = [...new Set(permissions)];
    for (const user of db.adminUsers) if (user.role === role) user.permissions = [...def.permissions];
    audit(u, 'role.update', 'Role', role, `Updated permissions for ${def.label} (${def.permissions.length} permissions)`);
    return def;
  }),
  route('get', '/admin/users', (ctx) => { requireAdmin(ctx, 'roles:view'); return paginate(db.adminUsers, ctx.url); }),
  route('post', '/admin/users', async (ctx) => {
    const u = requireAdmin(ctx, 'roles:create');
    const { name, email, role } = await ctx.body<{ name?: string; email?: string; role?: AdminRole }>();
    const errors: Record<string, string[]> = {};
    if (!name?.trim()) errors.name = ['Name is required'];
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) errors.email = ['Enter a valid email'];
    if (!role || !ROLES.includes(role)) errors.role = ['Choose a role'];
    if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
    if (db.adminUsers.some((x) => x.email.toLowerCase() === (email as string).toLowerCase())) conflict('DUPLICATE_EMAIL', 'A user with this email already exists', { email: ['Already invited'] });
    const def = db.roles.find((r) => r.role === role);
    const user: AdminUser = { id: uid('adm'), name: (name as string).trim(), email: (email as string).toLowerCase(), role: role as AdminRole, permissions: [...(def?.permissions ?? ROLE_PERMISSIONS[role as AdminRole])], avatarUrl: null, lastLoginAt: null, status: 'ACTIVE', mfaEnabled: false };
    db.adminUsers.push(user);
    audit(u, 'user.invite', 'AdminUser', user.id, `Invited ${user.email} as ${def?.label ?? role}`);
    ctx.status(201);
    return user;
  }),
  route('patch', '/admin/users/:id', async (ctx) => {
    const u = requireAdmin(ctx, 'roles:edit');
    const target = db.adminUsers.find((x) => x.id === ctx.param('id'));
    if (!target) notFound('User');
    const data = await ctx.body<Partial<Pick<AdminUser, 'name' | 'role' | 'status'>>>();
    if (data.role && !ROLES.includes(data.role)) validation('Unknown role', { role: ['Invalid'] });
    if (target.id === u.id && (data.status === 'INACTIVE' || (data.role && data.role !== u.role))) conflict('SELF_MODIFY', 'You cannot change your own role or deactivate yourself');
    if (target.role === 'SUPER_ADMIN' && (data.status === 'INACTIVE' || (data.role && data.role !== 'SUPER_ADMIN')) && db.adminUsers.filter((x) => x.role === 'SUPER_ADMIN' && x.status === 'ACTIVE').length <= 1) conflict('LAST_SUPER_ADMIN', 'At least one active Super admin is required');
    if (data.role && data.role !== target.role) { target.role = data.role; target.permissions = [...(db.roles.find((r) => r.role === data.role)?.permissions ?? ROLE_PERMISSIONS[data.role])]; }
    if (data.name !== undefined) target.name = data.name;
    if (data.status !== undefined) target.status = data.status;
    audit(u, 'user.update', 'AdminUser', target.id, `Updated ${target.email}`);
    return target;
  }),
  route('get', '/admin/audit-logs', (ctx) => {
    requireAdmin(ctx, 'settings:view');
    let list = db.auditLogs;
    const actorId = ctx.query('actorId'); if (actorId) list = list.filter((l) => l.actor.id === actorId);
    const entityType = ctx.query('entityType'); if (entityType) list = list.filter((l) => l.entityType === entityType);
    const from = ctx.query('from'); const to = ctx.query('to'); if (from || to) list = list.filter((l) => inRange(l.at, from, to));
    return paginate(list, ctx.url);
  }),
];

const SECTIONS: (keyof AppSettings)[] = ['business', 'booking', 'taxes', 'commission', 'integrations', 'notificationTemplates', 'legal'];

export const adminSettingsHandlers = [
  route('get', '/admin/settings', (ctx) => { requireAdmin(ctx, 'settings:view'); return db.settings; }),
  route('get', '/admin/settings/integrations/status', (ctx) => {
    requireAdmin(ctx, 'settings:view');
    return INTEGRATION_KEYS.map((k) => ({ key: k.key, label: k.label, configured: !!db.secrets[k.key], lastTestedAt: db.secrets[k.key]?.lastTestedAt }));
  }),
  route('put', '/admin/settings/integrations/:key', async (ctx) => {
    const u = requireAdmin(ctx, 'settings:edit');
    const key = ctx.param('key');
    if (!INTEGRATION_KEYS.some((k) => k.key === key)) notFound('Integration key');
    const { value } = await ctx.body<{ value?: string }>();
    if (!value?.trim()) validation('Value cannot be empty', { value: ['Required'] });
    db.secrets[key] = { setAt: new Date().toISOString() }; // write-only: the value itself is never stored or echoed
    audit(u, 'settings.secret', 'Settings', key, `Updated secret ${key}`);
    return undefined;
  }),
  route('post', '/admin/settings/integrations/:key/test', (ctx) => {
    const u = requireAdmin(ctx, 'settings:edit');
    const key = ctx.param('key');
    const meta = INTEGRATION_KEYS.find((k) => k.key === key);
    if (!meta) notFound('Integration key');
    const secret = db.secrets[key];
    if (!secret) return { ok: false, message: `${meta.label} is not configured yet` };
    secret.lastTestedAt = new Date().toISOString();
    audit(u, 'settings.test', 'Settings', key, `Tested ${meta.label}`);
    return { ok: true, message: `${meta.label} responded in ${120 + (Date.now() % 180)} ms` };
  }),
  route('patch', '/admin/settings/:section', async (ctx) => {
    const u = requireAdmin(ctx, 'settings:edit');
    const section = ctx.param('section') as keyof AppSettings;
    if (!SECTIONS.includes(section)) notFound('Settings section');
    const data = await ctx.body<unknown>();
    if (section === 'notificationTemplates') {
      if (!Array.isArray(data)) validation('notificationTemplates must be an array');
      db.settings.notificationTemplates = data as AppSettings['notificationTemplates'];
    } else {
      if (!data || typeof data !== 'object' || Array.isArray(data)) validation('Expected an object');
      const current = db.settings[section] as Record<string, unknown>;
      const patch = data as Record<string, unknown>;
      if (section === 'booking') {
        const b = { ...current, ...patch } as AppSettings['booking'];
        const errors: Record<string, string[]> = {};
        if (!(b.slotDurationMinutes >= 15 && b.slotDurationMinutes <= 240)) errors.slotDurationMinutes = ['15 to 240 minutes'];
        if (!(b.cancellationFeePercent >= 0 && b.cancellationFeePercent <= 100)) errors.cancellationFeePercent = ['0 to 100'];
        if (!/^\d{2}:\d{2}$/.test(b.operatingHours?.start ?? '') || !/^\d{2}:\d{2}$/.test(b.operatingHours?.end ?? '') || b.operatingHours.start >= b.operatingHours.end) errors.operatingHours = ['End must be after start (HH:mm)'];
        if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
      }
      if (section === 'commission') {
        const c = { ...current, ...patch } as AppSettings['commission'];
        if (!(c.defaultRatePercent >= 0 && c.defaultRatePercent <= 100)) validation('Commission must be 0 to 100%', { defaultRatePercent: ['0 to 100'] });
        if (!(c.minPayout >= 0)) validation('Minimum payout cannot be negative', { minPayout: ['Invalid'] });
        const global = db.commissionRules.find((r) => r.scope === 'GLOBAL' && r.active); if (global) global.ratePercent = c.defaultRatePercent;
      }
      (db.settings as unknown as Record<string, unknown>)[section] = { ...current, ...patch, ...(patch.operatingHours && current.operatingHours ? { operatingHours: { ...(current.operatingHours as object), ...(patch.operatingHours as object) } } : {}) };
    }
    audit(u, 'settings.update', 'Settings', section, `Updated ${section} settings`);
    return db.settings;
  }),
];
