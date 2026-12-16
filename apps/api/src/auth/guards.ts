/** Request guards plus the audit and notification helpers used across modules. */
import type { AdminUser, Customer, Notification, Permission, Technician } from '@fixit/api-client';
import type { Ctx } from '../http/route';
import { forbidden, unauthorized } from '../http/errors';
import { uid } from '../http/util';
import type { AppStore } from '../store/store';
import type { Principal } from './tokens';

/** Caller with a live (non-revoked) session. */
export async function currentPrincipal(ctx: Ctx): Promise<Principal> {
  const p = ctx.principal;
  if (!p) unauthorized();
  if (p.sessionId) {
    const s = await ctx.store.sessions.get(p.sessionId);
    if (!s || s.revokedAt) unauthorized('Session expired');
  }
  return p;
}

export async function requireCustomer(ctx: Ctx): Promise<Customer> {
  const p = await currentPrincipal(ctx);
  if (p.type !== 'customer') unauthorized('Customer session required');
  const c = await ctx.store.customers.get(p.id);
  if (!c) unauthorized('Session expired');
  if (c.status !== 'ACTIVE') forbidden('This account has been deactivated. Please contact support.');
  return c;
}

export async function requireTechnician(ctx: Ctx): Promise<Technician> {
  const p = await currentPrincipal(ctx);
  if (p.type !== 'technician') unauthorized('Technician session required');
  const t = await ctx.store.technicians.get(p.id);
  if (!t) unauthorized('Session expired');
  if (t.kycStatus === 'SUSPENDED') forbidden('This account has been suspended. Please contact support.');
  return t;
}

/** Admin with every listed permission. SUPER_ADMIN passes all checks. */
export async function requireAdmin(ctx: Ctx, permission?: Permission | Permission[]): Promise<AdminUser> {
  const p = await currentPrincipal(ctx);
  if (p.type !== 'admin') unauthorized('Admin session required');
  const u = await ctx.store.adminUsers.get(p.id);
  if (!u) unauthorized('Session expired');
  if (u.status !== 'ACTIVE') unauthorized('Account disabled');
  if (permission && u.role !== 'SUPER_ADMIN') {
    const needed = Array.isArray(permission) ? permission : [permission];
    const missing = needed.filter((x) => !u.permissions.includes(x));
    if (missing.length) forbidden(`Missing permission: ${missing.join(', ')}`);
  }
  return u;
}

/** Whoever is signed in (any type), for /auth/me. */
export async function currentUser(ctx: Ctx): Promise<Customer | AdminUser | Technician> {
  const p = await currentPrincipal(ctx);
  const found = p.type === 'admin' ? await ctx.store.adminUsers.get(p.id) : p.type === 'customer' ? await ctx.store.customers.get(p.id) : await ctx.store.technicians.get(p.id);
  if (!found) unauthorized('Session expired');
  return found;
}

/** Append an audit log entry for an admin action that changed data. */
export function audit(ctx: Ctx, actor: AdminUser, action: string, entityType: string, entityId: string, summary: string): void {
  ctx.store.auditLogs.add({ id: uid('aud'), at: new Date().toISOString(), actor: { id: actor.id, name: actor.name, role: actor.role }, action, entityType, entityId, summary, ip: ctx.ip });
}

export type NotificationInput = Pick<Notification, 'title' | 'body' | 'type' | 'link'>;

/** Create an in-app notification for a user (customer, technician or admin id). */
export function notify(store: AppStore, userId: string, n: NotificationInput): Notification {
  const doc: Notification = { id: uid('ntf'), read: false, createdAt: new Date().toISOString(), ...n };
  store.notifications.add(doc, { owner: userId });
  return doc;
}
