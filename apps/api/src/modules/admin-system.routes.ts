/** Admin: reviews, complaints, support tickets, roles and admin users, audit logs, settings and integrations. */
import { randomBytes } from 'node:crypto';
import type { AdminRole, AdminUser, AppSettings, Complaint, Permission, SupportTicket } from '@fixit/api-client';
import { audit, notify, requireAdmin } from '../auth/guards';
import { hashPassword, revokeAllSessions, sha256 } from '../auth/tokens';
import { conflict, forbidden, notFound, validation } from '../http/errors';
import { route, type Ctx, type RouteDef } from '../http/route';
import { addMinutes, clone, iso, nowIso, paginate, rangeBounds, uid } from '../http/util';
import type { Where } from '../store/store';

const ROLES: AdminRole[] = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS_MANAGER', 'BOOKING_MANAGER', 'TECHNICIAN_MANAGER', 'FINANCE_MANAGER', 'CUSTOMER_SUPPORT'];
const PERMISSION_RE = /^(dashboard|bookings|customers|technicians|services|pricing|coupons|banners|payments|payouts|products|orders|reviews|reports|roles|settings):(view|create|edit|delete|approve|export)$/;
const COMPLAINT_STATUSES: Complaint['status'][] = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'];
const TICKET_STATUSES: SupportTicket['status'][] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
/** An invited admin has this long to choose a password from the emailed link. */
const INVITE_TTL_MINUTES = 72 * 60;
const MAX_SECRET_LENGTH = 4096;

export const INTEGRATION_KEYS: { key: string; label: string }[] = [
  { key: 'RAZORPAY_KEY_ID', label: 'Razorpay key ID' }, { key: 'RAZORPAY_KEY_SECRET', label: 'Razorpay key secret' }, { key: 'RAZORPAY_WEBHOOK_SECRET', label: 'Razorpay webhook secret' },
  { key: 'MSG91_AUTH_KEY', label: 'MSG91 SMS auth key' }, { key: 'FCM_SERVER_KEY', label: 'Firebase Cloud Messaging server key' }, { key: 'GOOGLE_MAPS_API_KEY', label: 'Google Maps API key' }, { key: 'SMTP_PASSWORD', label: 'SMTP password' },
];

/* ---------------- Settings shape ---------------- */
type FieldType = 'string' | 'number' | 'boolean' | 'object';
type ObjectSection = Exclude<keyof AppSettings, 'notificationTemplates'>;
const SECTION_FIELDS: Record<ObjectSection, Record<string, FieldType>> = {
  business: { name: 'string', supportEmail: 'string', supportPhone: 'string', address: 'string', gstin: 'string', currency: 'string', timezone: 'string' },
  booking: {
    slotDurationMinutes: 'number', operatingHours: 'object', maxDaysAhead: 'number', freeCancellationHours: 'number', cancellationFeePercent: 'number', rescheduleLimit: 'number',
    technicianResponseSeconds: 'number', autoAssign: 'boolean', payAfterServiceEnabled: 'boolean',
  },
  taxes: { defaultRatePercent: 'number', inclusive: 'boolean' },
  commission: { defaultRatePercent: 'number', payoutMode: 'string', minPayout: 'number', payoutDay: 'string' },
  integrations: { paymentGateway: 'string', smsProvider: 'string', mapsEnabled: 'boolean', pushEnabled: 'boolean' },
  legal: { termsUrl: 'string', privacyUrl: 'string', refundPolicy: 'string' },
};
const SECTIONS: (keyof AppSettings)[] = ['business', 'booking', 'taxes', 'commission', 'integrations', 'notificationTemplates', 'legal'];
const CHANNELS = ['PUSH', 'SMS', 'EMAIL'];

/** Keeps only the fields that belong to the section and checks their types. */
function sectionPatch(section: ObjectSection, data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const errors: Record<string, string[]> = {};
  for (const [key, type] of Object.entries(SECTION_FIELDS[section])) {
    const v = data[key];
    if (v === undefined) continue;
    const ok = type === 'object' ? !!v && typeof v === 'object' && !Array.isArray(v) : type === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeof v === type;
    if (ok) out[key] = v; else errors[key] = ['Invalid value'];
  }
  if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
  return out;
}

function cleanTemplates(data: unknown): AppSettings['notificationTemplates'] {
  if (!Array.isArray(data)) validation('notificationTemplates must be an array');
  return data.map((raw: Record<string, unknown>) => {
    const t = raw && typeof raw === 'object' ? raw : {};
    if (typeof t.key !== 'string' || !t.key || typeof t.label !== 'string' || !Array.isArray(t.channels) || t.channels.some((c) => !CHANNELS.includes(c as string))) {
      validation('Each template needs a key, a label and valid channels', { notificationTemplates: ['Invalid template'] });
    }
    return { key: t.key, label: t.label, channels: [...new Set(t.channels as ('PUSH' | 'SMS' | 'EMAIL')[])], enabled: !!t.enabled };
  });
}

/** Where the admin web lives, for links in emails. Only origins this server trusts are used. */
function adminWebOrigin(ctx: Ctx): string {
  const origin = ctx.header('origin');
  return origin && ctx.cfg.corsOrigins.includes(origin) ? origin : ctx.cfg.corsOrigins[0] ?? ctx.cfg.publicUrl;
}

export const adminSystemRoutes: RouteDef[] = [
  /* ---------------- Reviews ---------------- */
  route('get', '/admin/reviews', async (ctx) => {
    await requireAdmin(ctx, 'reviews:view');
    const where: Where = { flagged: ctx.queryBool('flagged') };
    const rating = ctx.queryNum('rating');
    if (rating !== undefined) where.rating = Number.isInteger(rating) ? rating : -1;
    const technicianId = ctx.query('technicianId');
    if (technicianId) {
      // Reviews do not carry the technician id; it comes from the booking they belong to.
      const rows = await ctx.store.sql<{ id: string }>('SELECT r.id FROM reviews r JOIN bookings b ON b.id = r.booking_id WHERE b.technician_id = $1', [technicianId]);
      where.id = rows.map((r) => r.id);
    }
    return ctx.store.reviews.list(ctx.listQuery(), where);
  }),

  route('post', '/admin/reviews/:id/reply', async (ctx) => {
    const admin = await requireAdmin(ctx, 'reviews:edit');
    const r = await ctx.store.reviews.get(ctx.param('id'));
    if (!r) notFound('Review');
    const { reply } = await ctx.body<{ reply?: string }>();
    if (typeof reply !== 'string' || !reply.trim()) validation('Reply cannot be empty', { reply: ['Required'] });
    r.reply = reply.trim();
    const b = await ctx.store.bookings.get(r.bookingId);
    if (b) notify(ctx.store, b.customer.id, { title: 'FixiT replied to your review', body: r.reply, type: 'BOOKING', link: `/bookings/${b.id}` });
    audit(ctx, admin, 'review.reply', 'Review', r.id, `Replied to review on ${b?.reference ?? r.bookingId}`);
    return r;
  }),

  route('post', '/admin/reviews/:id/flag', async (ctx) => {
    const admin = await requireAdmin(ctx, 'reviews:edit');
    const r = await ctx.store.reviews.get(ctx.param('id'));
    if (!r) notFound('Review');
    const { flagged } = await ctx.body<{ flagged?: boolean }>();
    r.flagged = !!flagged;
    audit(ctx, admin, flagged ? 'review.flag' : 'review.unflag', 'Review', r.id, `${flagged ? 'Flagged' : 'Unflagged'} review ${r.id}`);
    return r;
  }),

  /* ---------------- Complaints ---------------- */
  route('get', '/admin/complaints', async (ctx) => {
    await requireAdmin(ctx, 'reviews:view');
    return ctx.store.complaints.list(ctx.listQuery(), { status: ctx.query('status') });
  }),

  route('post', '/admin/complaints/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'reviews:edit');
    const c = await ctx.store.complaints.get(ctx.param('id'));
    if (!c) notFound('Complaint');
    const { status, resolution } = await ctx.body<{ status?: Complaint['status']; resolution?: string }>();
    if (!status || !COMPLAINT_STATUSES.includes(status)) validation('Invalid status', { status: ['Invalid'] });
    if (resolution != null && typeof resolution !== 'string') validation('Invalid resolution', { resolution: ['Invalid'] });
    if ((status === 'RESOLVED' || status === 'DISMISSED') && !resolution?.trim()) validation('Add a resolution note', { resolution: ['Required'] });
    c.status = status;
    if (resolution != null) c.resolution = resolution;
    const b = await ctx.store.bookings.get(c.bookingId);
    audit(ctx, admin, 'complaint.update', 'Complaint', c.id, `Complaint on ${b?.reference ?? c.bookingId} marked ${status}`);
    return c;
  }),

  /* ---------------- Support tickets ---------------- */
  // The admin web shows tickets under "Reviews & support" (reviews:view), so that is the permission used
  // here; the mock asked for customers:view, which locked out roles that can open the page.
  route('get', '/admin/support/tickets', async (ctx) => {
    await requireAdmin(ctx, 'reviews:view');
    return ctx.store.tickets.list(ctx.listQuery(), { status: ctx.query('status'), priority: ctx.query('priority') });
  }),

  route('post', '/admin/support/tickets/:id/messages', async (ctx) => {
    const admin = await requireAdmin(ctx, 'reviews:view');
    const t = await ctx.store.tickets.get(ctx.param('id'));
    if (!t) notFound('Ticket');
    const { message, status } = await ctx.body<{ message?: string; status?: SupportTicket['status'] }>();
    if (typeof message !== 'string' || !message.trim()) validation('Message cannot be empty', { message: ['Required'] });
    if (status != null && !TICKET_STATUSES.includes(status)) validation('Invalid status', { status: ['Invalid'] });
    const now = nowIso();
    t.messages.push({ id: uid('tm'), from: 'AGENT', body: message.trim(), at: now });
    t.updatedAt = now;
    t.status = status ?? (t.status === 'OPEN' ? 'IN_PROGRESS' : t.status);
    notify(ctx.store, t.customer.id, { title: `Update on "${t.subject}"`, body: message.trim(), type: 'SYSTEM', link: `/support/${t.id}` });
    audit(ctx, admin, 'ticket.reply', 'SupportTicket', t.id, `Replied to ticket "${t.subject}"`);
    return t;
  }),

  /* ---------------- Roles ---------------- */
  route('get', '/admin/roles', async (ctx) => {
    await requireAdmin(ctx, 'roles:view');
    const users = await ctx.store.adminUsers.all();
    return (await ctx.store.roles.all())
      .map((r) => ({ ...clone(r), usersCount: users.filter((u) => u.role === r.role).length }))
      .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  }),

  route('put', '/admin/roles/:role', async (ctx) => {
    const admin = await requireAdmin(ctx, 'roles:edit');
    const role = ctx.param('role') as AdminRole;
    const def = await ctx.store.roles.get(role);
    if (!def) notFound('Role');
    if (def.system) conflict('SYSTEM_ROLE', 'The Super admin role cannot be modified');
    const { permissions } = await ctx.body<{ permissions?: Permission[] }>();
    if (!Array.isArray(permissions) || permissions.some((p) => typeof p !== 'string' || !PERMISSION_RE.test(p))) validation('Invalid permission list', { permissions: ['Unknown permission'] });
    def.permissions = [...new Set(permissions)];
    const holders = await ctx.store.adminUsers.find({ role });
    for (const user of holders) user.permissions = [...def.permissions];
    def.usersCount = holders.length;
    audit(ctx, admin, 'role.update', 'Role', role, `Updated permissions for ${def.label} (${def.permissions.length} permissions)`);
    return def;
  }),

  /* ---------------- Admin users ---------------- */
  route('get', '/admin/users', async (ctx) => {
    await requireAdmin(ctx, 'roles:view');
    return paginate(await ctx.store.adminUsers.all(), ctx.listQuery());
  }),

  route('post', '/admin/users', async (ctx) => {
    const admin = await requireAdmin(ctx, 'roles:create');
    const body = await ctx.body<{ name?: string; email?: string; role?: AdminRole }>();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body.role;
    const errors: Record<string, string[]> = {};
    if (!name) errors.name = ['Name is required'];
    if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = ['Enter a valid email'];
    if (!role || !ROLES.includes(role)) errors.role = ['Choose a role'];
    if (Object.keys(errors).length || !role) validation('Please fix the highlighted fields', errors);
    if (role === 'SUPER_ADMIN' && admin.role !== 'SUPER_ADMIN') forbidden('Only a Super admin can create another Super admin');
    if (await ctx.store.adminUsers.findOne({ email })) conflict('DUPLICATE_EMAIL', 'A user with this email already exists', { email: ['Already invited'] });
    const def = await ctx.store.roles.get(role);
    if (!def) validation('Please fix the highlighted fields', { role: ['Choose a role'] });
    const user: AdminUser = { id: uid('adm'), name, email, role, permissions: [...def.permissions], avatarUrl: null, lastLoginAt: null, status: 'ACTIVE', mfaEnabled: false };
    ctx.store.adminUsers.add(user);

    // The account gets a random password nobody knows; the invitee chooses their own through a single-use link.
    ctx.store.adminCredentials.add({ passwordHash: await hashPassword(randomBytes(32).toString('base64url')), updatedAt: nowIso(), mfaSecret: null }, { id: user.id });
    const token = randomBytes(32).toString('base64url');
    ctx.store.passwordResets.add({ id: uid('rst'), adminId: user.id, tokenHash: sha256(token), expiresAt: iso(addMinutes(new Date(), INVITE_TTL_MINUTES)), usedAt: null });
    const origin = adminWebOrigin(ctx);
    const inviter = admin.name;
    ctx.afterCommit(() => ctx.services.mailer.send(
      email, 'You have been invited to FixiT admin',
      `${inviter} invited you to the FixiT admin console as ${def.label}.\n\nChoose your password within ${INVITE_TTL_MINUTES / 60} hours using this link:\n${origin}/reset-password?token=${token}\n\nIf you were not expecting this, ignore this email.`,
    ));
    audit(ctx, admin, 'user.invite', 'AdminUser', user.id, `Invited ${user.email} as ${def.label}`);
    ctx.status(201);
    return user;
  }),

  route('patch', '/admin/users/:id', async (ctx) => {
    const admin = await requireAdmin(ctx, 'roles:edit');
    const target = await ctx.store.adminUsers.get(ctx.param('id'));
    if (!target) notFound('User');
    const data = await ctx.body<Partial<Pick<AdminUser, 'name' | 'role' | 'status'>>>();
    if (data.role != null && !ROLES.includes(data.role)) validation('Unknown role', { role: ['Invalid'] });
    if (data.status != null && data.status !== 'ACTIVE' && data.status !== 'INACTIVE') validation('Unknown status', { status: ['Invalid'] });
    if (data.name != null && (typeof data.name !== 'string' || !data.name.trim())) validation('Name is required', { name: ['Required'] });
    const roleChange = !!data.role && data.role !== target.role;
    const deactivating = data.status === 'INACTIVE' && target.status !== 'INACTIVE';
    if (target.id === admin.id && (data.status === 'INACTIVE' || roleChange)) conflict('SELF_MODIFY', 'You cannot change your own role or deactivate yourself');
    if (target.role === 'SUPER_ADMIN' && target.status === 'ACTIVE' && (data.status === 'INACTIVE' || roleChange) && (await ctx.store.adminUsers.count({ role: 'SUPER_ADMIN', status: 'ACTIVE' })) <= 1) {
      conflict('LAST_SUPER_ADMIN', 'At least one active Super admin is required');
    }
    if ((target.role === 'SUPER_ADMIN' || data.role === 'SUPER_ADMIN') && admin.role !== 'SUPER_ADMIN') forbidden('Only a Super admin can manage Super admin accounts');
    if (roleChange && data.role) {
      const def = await ctx.store.roles.get(data.role);
      if (!def) validation('Unknown role', { role: ['Invalid'] });
      target.role = data.role;
      target.permissions = [...def.permissions];
    }
    if (data.name != null) target.name = data.name.trim();
    if (data.status != null) target.status = data.status;
    // Existing sessions must not outlive a deactivation or keep working across a role change.
    if (roleChange || deactivating) await revokeAllSessions(ctx.store, target.id);
    audit(ctx, admin, 'user.update', 'AdminUser', target.id, `Updated ${target.email}`);
    return target;
  }),

  /* ---------------- Audit logs ---------------- */
  // Guarded by roles:view, the permission of the admin web's audit page (the mock asked for settings:view).
  route('get', '/admin/audit-logs', async (ctx) => {
    await requireAdmin(ctx, 'roles:view');
    const from = ctx.query('from');
    const to = ctx.query('to');
    return ctx.store.auditLogs.list(ctx.listQuery(), { actorId: ctx.query('actorId'), entityType: ctx.query('entityType'), at: from || to ? rangeBounds(from, to) : undefined });
  }),

  /* ---------------- Settings ---------------- */
  route('get', '/admin/settings', async (ctx) => {
    await requireAdmin(ctx, 'settings:view');
    return ctx.store.kv('settings');
  }),

  route('get', '/admin/settings/integrations/status', async (ctx) => {
    await requireAdmin(ctx, 'settings:view');
    const secrets = await ctx.store.kv('secrets');
    return INTEGRATION_KEYS.map((k) => ({ key: k.key, label: k.label, configured: !!secrets[k.key], ...(secrets[k.key]?.lastTestedAt ? { lastTestedAt: secrets[k.key]!.lastTestedAt } : {}) }));
  }),

  route('put', '/admin/settings/integrations/:key', async (ctx) => {
    const admin = await requireAdmin(ctx, 'settings:edit');
    const key = ctx.param('key');
    if (!INTEGRATION_KEYS.some((k) => k.key === key)) notFound('Integration key');
    const { value } = await ctx.body<{ value?: string }>();
    if (typeof value !== 'string' || !value.trim()) validation('Value cannot be empty', { value: ['Required'] });
    if (value.length > MAX_SECRET_LENGTH) validation('Value is too long', { value: ['Too long'] });
    // Write-only: only the fact that the key was set is recorded. The value is not stored, logged or echoed.
    (await ctx.store.kv('secrets'))[key] = { setAt: nowIso() };
    audit(ctx, admin, 'settings.secret', 'Settings', key, `Updated secret ${key}`);
    return undefined;
  }),

  route('post', '/admin/settings/integrations/:key/test', async (ctx) => {
    const admin = await requireAdmin(ctx, 'settings:edit');
    const key = ctx.param('key');
    const meta = INTEGRATION_KEYS.find((k) => k.key === key);
    if (!meta) notFound('Integration key');
    const secret = (await ctx.store.kv('secrets'))[key];
    if (!secret) return { ok: false, message: `${meta.label} is not configured yet` };
    secret.lastTestedAt = nowIso();
    audit(ctx, admin, 'settings.test', 'Settings', key, `Tested ${meta.label}`);
    // No provider is called yet, so this confirms configuration only and says so.
    return { ok: true, message: `${meta.label} is configured. A live connection check is not available yet.` };
  }),

  route('patch', '/admin/settings/:section', async (ctx) => {
    const admin = await requireAdmin(ctx, 'settings:edit');
    const section = ctx.param('section') as keyof AppSettings;
    if (!SECTIONS.includes(section)) notFound('Settings section');
    const data = await ctx.body<unknown>();
    const settings = await ctx.store.kv('settings');
    if (section === 'notificationTemplates') {
      settings.notificationTemplates = cleanTemplates(data);
    } else {
      if (!data || typeof data !== 'object' || Array.isArray(data)) validation('Expected an object');
      const current = settings[section] as Record<string, unknown>;
      const patch = sectionPatch(section, data as Record<string, unknown>);
      const merged: Record<string, unknown> = { ...current, ...patch, ...(patch.operatingHours && current.operatingHours ? { operatingHours: { ...(current.operatingHours as object), ...(patch.operatingHours as object) } } : {}) };
      if (section === 'business' && merged.currency !== 'INR') validation('Only INR is supported', { currency: ['Invalid'] });
      if (section === 'booking') {
        const b = merged as unknown as AppSettings['booking'];
        const errors: Record<string, string[]> = {};
        if (!(b.slotDurationMinutes >= 15 && b.slotDurationMinutes <= 240)) errors.slotDurationMinutes = ['15 to 240 minutes'];
        if (!(b.cancellationFeePercent >= 0 && b.cancellationFeePercent <= 100)) errors.cancellationFeePercent = ['0 to 100'];
        const { start, end } = b.operatingHours ?? {};
        if (typeof start !== 'string' || typeof end !== 'string' || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || start >= end) errors.operatingHours = ['End must be after start (HH:mm)'];
        else b.operatingHours = { start, end };
        for (const k of ['maxDaysAhead', 'freeCancellationHours', 'rescheduleLimit', 'technicianResponseSeconds'] as const) if (!(b[k] >= 0)) errors[k] = ['Cannot be negative'];
        if (Object.keys(errors).length) validation('Please fix the highlighted fields', errors);
      }
      if (section === 'taxes') {
        const t = merged as unknown as AppSettings['taxes'];
        if (!(t.defaultRatePercent >= 0 && t.defaultRatePercent <= 100)) validation('Tax rate must be 0 to 100%', { defaultRatePercent: ['0 to 100'] });
      }
      if (section === 'integrations') {
        const i = merged as unknown as AppSettings['integrations'];
        if (!['RAZORPAY', 'PAYU', 'STRIPE'].includes(i.paymentGateway)) validation('Unknown payment gateway', { paymentGateway: ['Invalid'] });
      }
      if (section === 'commission') {
        const c = merged as unknown as AppSettings['commission'];
        if (!(c.defaultRatePercent >= 0 && c.defaultRatePercent <= 100)) validation('Commission must be 0 to 100%', { defaultRatePercent: ['0 to 100'] });
        if (!(c.minPayout >= 0)) validation('Minimum payout cannot be negative', { minPayout: ['Invalid'] });
        if (c.payoutMode !== 'MANUAL' && c.payoutMode !== 'AUTO') validation('Unknown payout mode', { payoutMode: ['Invalid'] });
        const global = await ctx.store.commissionRules.findOne({ scope: 'GLOBAL', active: true });
        if (global) global.ratePercent = c.defaultRatePercent;
      }
      (settings as unknown as Record<string, unknown>)[section] = merged;
    }
    audit(ctx, admin, 'settings.update', 'Settings', section, `Updated ${section} settings`);
    return settings;
  }),
];
