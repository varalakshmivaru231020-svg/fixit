/**
 * First start on an empty database (production path): bootstrap writes reference data and one
 * super admin, the server runs on it, and the admin can sign in and invite colleagues.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi, createHttp } from '@fixit/api-client';
import { buildApp, type BuiltApp } from '../src/app';
import { bootstrapDatabase, validateBootstrapInput } from '../src/bootstrap';
import type { Database } from '../src/db/driver';
import { migrate } from '../src/db/schema';
import type { ConsoleMailer } from '../src/services';
import { openTestDatabase } from './helpers';

const INPUT = { email: 'Owner@Example.com', password: 'correct-horse-battery-staple', name: 'Owner' };

const count = async (db: Database, table: string) => Number((await db.query<{ n: string | number }>(`SELECT count(*) AS n FROM ${table}`)).rows[0]?.n);

describe('bootstrap', () => {
  let db: Database;
  let built: BuiltApp;
  let baseUrl: string;
  let token = '';
  const get = async <T,>(path: string): Promise<T> => {
    const res = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status, `GET ${path}`).toBe(200);
    return res.json() as Promise<T>;
  };

  beforeAll(async () => {
    db = await openTestDatabase();
    await migrate(db);
    await bootstrapDatabase(db, INPUT);
    built = await buildApp({ db, config: { env: 'test', seedOnEmpty: false, runJobs: false, logLevel: 'silent', otpMode: 'fixed', publicUrl: 'http://127.0.0.1' } });
    baseUrl = `${await built.app.listen({ port: 0, host: '127.0.0.1' })}/api/v1`;
  });
  afterAll(async () => { await built.close(); await db.close(); });

  it('rejects unusable credentials', () => {
    expect(validateBootstrapInput({ email: 'nope', password: 'short' })).toHaveLength(2);
    expect(validateBootstrapInput({ email: 'a@b.co', password: 'aaaaaaaaaaaaaaaa' })).toEqual([expect.stringContaining('too weak')]);
    expect(validateBootstrapInput({ email: 'a@b.co', password: 'Admin@123Admin@123' })).toEqual([expect.stringContaining('demo password')]);
    expect(validateBootstrapInput(INPUT)).toEqual([]);
  });

  it('refuses invalid input without touching the database', async () => {
    const fresh = await openTestDatabase();
    try {
      await migrate(fresh);
      await expect(bootstrapDatabase(fresh, { email: 'x@y.z', password: 'short' })).rejects.toThrow(/at least 12/);
      expect(await count(fresh, 'kv')).toBe(0);
      expect(await count(fresh, 'admin_users')).toBe(0);
    } finally { await fresh.close(); }
  });

  it('refuses to run on a database that already has admins', async () => {
    await expect(bootstrapDatabase(db, INPUT)).rejects.toThrow(/already has admin users/);
    expect(await count(db, 'admin_users')).toBe(1);
  });

  it('contains no demo data', async () => {
    for (const table of ['customers', 'technicians', 'bookings', 'services', 'products']) expect(await count(db, table), table).toBe(0);
    expect(await count(db, 'roles')).toBe(7);
    expect(await count(db, 'audit_logs')).toBe(1);
  });

  it('lets the super admin sign in with the lower-cased email', async () => {
    const anon = createApi(createHttp({ baseUrl, getAccessToken: () => null, idempotencyKey: () => 'bootstrap-login' }));
    const { session, user } = await anon.auth.adminLogin('owner@example.com', INPUT.password);
    expect(user.role).toBe('SUPER_ADMIN');
    expect(user.name).toBe('Owner');
    expect(user.mfaEnabled).toBe(false);
    expect(user.permissions).toContain('roles:create');
    token = session.accessToken;
  });

  it('serves settings, roles, integration status and FAQs from the defaults', async () => {
    const settings = await get<{ business: { name: string; gstin?: string; supportPhone: string }; booking: { slotDurationMinutes: number } }>('/admin/settings');
    expect(settings.business.name).toBe('FixiT');
    expect(settings.business.supportPhone).toBe('');
    expect(settings.business.gstin).toBeUndefined();
    expect(settings.booking.slotDurationMinutes).toBe(60);

    const rolesBody = await get<{ role: string; usersCount: number }[] | { items: { role: string; usersCount: number }[] }>('/admin/roles');
    const roles = Array.isArray(rolesBody) ? rolesBody : rolesBody.items;
    expect(roles).toHaveLength(7);
    expect(roles.find((r) => r.role === 'SUPER_ADMIN')?.usersCount).toBe(1);

    const status = await get<{ configured: boolean }[]>('/admin/settings/integrations/status');
    expect(status.length).toBeGreaterThan(0);
    expect(status.every((s) => !s.configured)).toBe(true);

    const faqs = await (await fetch(`${baseUrl}/catalogue/faqs`)).json() as unknown[];
    expect(faqs.length).toBeGreaterThan(0);
  });

  it('can invite a second admin, so the system is usable from here', async () => {
    const res = await fetch(`${baseUrl}/admin/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ops', email: 'ops@example.com', role: 'OPERATIONS_MANAGER' }),
    });
    expect(res.status).toBe(201);
    const user = await res.json() as { role: string; permissions: string[] };
    expect(user.permissions).toContain('bookings:edit');
    expect((built.services.mailer as ConsoleMailer).sent).toHaveLength(1);
  });
});
