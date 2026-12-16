import type { AdminUser, Customer, Permission, Session, Technician } from '../../types';
import { db } from '../db';
import { addMinutes, forbidden, iso, principalOf, refreshTokenFor, tokenFor, unauthorized, type Ctx, type Principal } from '../util';

export function makeSession(p: Principal): Session {
  return { accessToken: tokenFor(p), refreshToken: refreshTokenFor(p), expiresAt: iso(addMinutes(new Date(), 60)) };
}

export function currentPrincipal(ctx: Ctx): Principal {
  const p = principalOf(ctx.request);
  if (!p) unauthorized();
  return p;
}

export function requireCustomer(ctx: Ctx): Customer {
  const p = currentPrincipal(ctx);
  if (p.type !== 'customer') unauthorized('Customer session required');
  const c = db.customers.find((x) => x.id === p.id);
  if (!c) unauthorized('Session expired');
  return c;
}

export function requireTechnician(ctx: Ctx): Technician {
  const p = currentPrincipal(ctx);
  if (p.type !== 'technician') unauthorized('Technician session required');
  const t = db.technicians.find((x) => x.id === p.id);
  if (!t) unauthorized('Session expired');
  return t;
}

export function requireAdmin(ctx: Ctx, permission?: Permission | Permission[]): AdminUser {
  const p = currentPrincipal(ctx);
  if (p.type !== 'admin') unauthorized('Admin session required');
  const u = db.adminUsers.find((x) => x.id === p.id);
  if (!u) unauthorized('Session expired');
  if (u.status !== 'ACTIVE') unauthorized('Account disabled');
  if (permission && u.role !== 'SUPER_ADMIN') {
    const needed = Array.isArray(permission) ? permission : [permission];
    const missing = needed.filter((x) => !u.permissions.includes(x));
    if (missing.length) forbidden(`Missing permission: ${missing.join(', ')}`);
  }
  return u;
}

/** Resolve whoever is logged in (any type), for /auth/me. */
export function currentUser(ctx: Ctx): Customer | AdminUser | Technician {
  const p = currentPrincipal(ctx);
  const found = p.type === 'admin' ? db.adminUsers.find((x) => x.id === p.id) : p.type === 'customer' ? db.customers.find((x) => x.id === p.id) : db.technicians.find((x) => x.id === p.id);
  if (!found) unauthorized('Session expired');
  return found;
}

export function audit(actor: AdminUser, action: string, entityType: string, entityId: string, summary: string) {
  db.auditLogs.unshift({ id: `aud_${Date.now().toString(36)}_${db.auditLogs.length}`, at: new Date().toISOString(), actor: { id: actor.id, name: actor.name, role: actor.role }, action, entityType, entityId, summary, ip: '127.0.0.1' });
}

export function notify(userId: string, n: { title: string; body: string; type: 'BOOKING' | 'PAYMENT' | 'ORDER' | 'PROMO' | 'SYSTEM'; link?: string }) {
  const list = (db.notifications[userId] ??= []);
  list.unshift({ id: `ntf_${Date.now().toString(36)}_${list.length}`, read: false, createdAt: new Date().toISOString(), ...n });
}
