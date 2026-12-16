/**
 * First start of a real (non-demo) database: writes the reference data the API cannot run without
 * (role definitions, settings, integration-secret registry, FAQ copy) and one SUPER_ADMIN account
 * whose credentials the operator supplies. Contains no demo data and is safe to run in production.
 *
 * Refuses to run when any admin user exists, so it cannot overwrite a live system.
 */
import type { AdminUser } from '@fixit/api-client';
import { FAQS, seedRoles, seedSettings } from '@fixit/api-client/mock/db';
import { hashPassword } from './auth/tokens';
import type { Database } from './db/driver';
import { uid } from './http/util';
import { isEmpty } from './seed';
import { createStore } from './store/store';

export interface BootstrapInput { email: string; password: string; name?: string }

export const MIN_BOOTSTRAP_PASSWORD_LENGTH = 12;

/** Returns the reasons the input is unusable; empty when it is fine. */
export function validateBootstrapInput(input: BootstrapInput): string[] {
  const problems: string[] = [];
  const email = input.email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) problems.push('BOOTSTRAP_ADMIN_EMAIL must be a valid email address');
  const pw = input.password;
  if (pw.length < MIN_BOOTSTRAP_PASSWORD_LENGTH) problems.push(`BOOTSTRAP_ADMIN_PASSWORD must be at least ${MIN_BOOTSTRAP_PASSWORD_LENGTH} characters`);
  else if (!pw.trim() || /^(.)\1*$/.test(pw)) problems.push('BOOTSTRAP_ADMIN_PASSWORD is too weak');
  if (/admin@123/i.test(pw)) problems.push('BOOTSTRAP_ADMIN_PASSWORD must not be the demo password');
  return problems;
}

/**
 * The mock's defaults with the demo company's details removed. Policy values (slot length,
 * cancellation window, commission, templates) stay, because the admin panel edits them later.
 */
export function productionDefaultSettings() {
  const s = seedSettings();
  s.business = { ...s.business, name: 'FixiT', supportEmail: '', supportPhone: '', address: '' };
  delete s.business.gstin;
  return s;
}

export async function bootstrapDatabase(db: Database, input: BootstrapInput, now = new Date()): Promise<AdminUser> {
  const problems = validateBootstrapInput(input);
  if (problems.length) throw new Error(`Cannot bootstrap:\n- ${problems.join('\n- ')}`);
  if (!(await isEmpty(db))) throw new Error('Database already has admin users. Nothing was changed.');

  const email = input.email.trim().toLowerCase();
  const name = input.name?.trim() || 'Super admin';
  const admin: AdminUser = {
    id: uid('adm'), name, email, role: 'SUPER_ADMIN', permissions: [...(seedRoles([]).find((r) => r.role === 'SUPER_ADMIN')?.permissions ?? [])],
    avatarUrl: null, lastLoginAt: null, status: 'ACTIVE', mfaEnabled: false,
  };
  const passwordHash = await hashPassword(input.password);
  const at = now.toISOString();

  await db.transaction(async (q) => {
    const store = createStore(q);
    store.adminUsers.add(admin);
    store.adminCredentials.add({ passwordHash, updatedAt: at, mfaSecret: null }, { id: admin.id });
    for (const role of seedRoles([admin])) store.roles.add(role);
    await store.setKv('settings', productionDefaultSettings());
    await store.setKv('secrets', {});
    await store.setKv('faqs', FAQS);
    store.auditLogs.add({
      id: uid('aud'), at, actor: { id: admin.id, name: admin.name, role: admin.role },
      action: 'system.bootstrap', entityType: 'AdminUser', entityId: admin.id, summary: `Database initialised; super admin ${admin.email} created`, ip: 'cli',
    });
    await store.flush();
  });
  return admin;
}
