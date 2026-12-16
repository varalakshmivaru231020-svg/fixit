/**
 * Test harness. Starts the real server on a random port with an in-memory Postgres (PGlite) loaded
 * with the demo seed, and talks to it through the frontends' own typed client, so every test also
 * checks the server against the contract in packages/api-client/src/endpoints.ts.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createApi, createHttp, HttpError, type Api } from '@fixit/api-client';
import { buildApp, type BuiltApp } from '../src/app';
import { createPglite, createPostgres, type Database } from '../src/db/driver';
import { migrate } from '../src/db/schema';
import { seedDatabase, SEED_ADMIN_PASSWORD } from '../src/seed';
import { MockGateway } from '../src/services';

export { HttpError };

export interface TestServer {
  built: BuiltApp;
  baseUrl: string;
  /** Client with no session. */
  anon: Api;
  /** Client using the given access token. */
  client(accessToken: string | null): Api;
  /** Signs in as a seeded admin role, e.g. 'super_admin', 'finance_manager'. Default: admin (no MFA). */
  admin(role?: string): Promise<Api>;
  /** Signs in (or registers) a customer by phone through the OTP flow. */
  customer(phone?: string): Promise<{ api: Api; id: string; phone: string }>;
  /** Signs in (or registers) a technician by phone through the OTP flow. */
  technician(phone?: string): Promise<{ api: Api; id: string; phone: string }>;
  gateway: MockGateway;
  /** Raw fetch against the API for cases the typed client cannot express. */
  raw(method: string, path: string, init?: { token?: string; body?: unknown; headers?: Record<string, string> }): Promise<Response>;
  close(): Promise<void>;
}

/** Phone numbers of seeded demo users (see packages/api-client/src/mock/index.ts). */
export const SEED = { customerPhone: '9876543210', technicianPhone: '9876501234', otp: '123456', adminPassword: SEED_ADMIN_PASSWORD };

/**
 * Fresh, empty database for one test file. Default: in-memory PGlite. With TEST_DATABASE_URL set
 * (CI does this against a PostgreSQL service), a throwaway schema on that server, dropped on close,
 * so files still run in parallel without seeing each other's rows.
 */
export async function openTestDatabase(): Promise<Database> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return createPglite('memory://');
  const schema = `test_${randomBytes(6).toString('hex')}`;
  const run = async (sql: string) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { await c.query(sql); } finally { await c.end(); } };
  await run(`CREATE SCHEMA ${schema}`);
  const db = createPostgres(url, { schema });
  return { ...db, async close() { await db.close(); await run(`DROP SCHEMA ${schema} CASCADE`); } };
}

export async function startTestServer(): Promise<TestServer> {
  const db = await openTestDatabase();
  await migrate(db);
  await seedDatabase(db, { env: 'test' });
  const built = await buildApp({ db, config: { env: 'test', seedOnEmpty: false, runJobs: false, logLevel: 'silent', otpMode: 'fixed', publicUrl: 'http://127.0.0.1' } });
  const address = await built.app.listen({ port: 0, host: '127.0.0.1' });
  const baseUrl = `${address}/api/v1`;
  let n = 0;
  const client = (token: string | null): Api => createApi(createHttp({ baseUrl, getAccessToken: () => token, idempotencyKey: () => `test-${Date.now()}-${n++}` }));
  const anon = client(null);

  const otpLogin = async (phone: string, audience: 'CUSTOMER' | 'TECHNICIAN') => {
    const { requestId } = await anon.auth.requestOtp(phone, audience);
    const { session } = await anon.auth.verifyOtp(requestId, SEED.otp);
    const api = client(session.accessToken);
    const me = (await api.auth.me()) as { id: string };
    return { api, id: me.id, phone };
  };

  return {
    built, baseUrl, anon, client,
    gateway: built.services.gateway as MockGateway,
    async admin(role = 'admin') {
      const email = role.includes('@') ? role : `${role}@fixit.in`;
      const { session } = await anon.auth.adminLogin(email, SEED.adminPassword, '123456');
      return client(session.accessToken);
    },
    customer: (phone = SEED.customerPhone) => otpLogin(phone, 'CUSTOMER'),
    technician: (phone = SEED.technicianPhone) => otpLogin(phone, 'TECHNICIAN'),
    raw: (method, path, init = {}) => fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...init.headers },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    }),
    async close() { await built.close(); await db.close(); },
  };
}

/** Asserts that a call rejects with the given HTTP status (and optional error code). */
export async function expectHttpError(p: Promise<unknown>, status: number, code?: string): Promise<HttpError> {
  try { await p; } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    if (e.status !== status || (code && e.body?.code !== code)) throw new Error(`Expected ${status}${code ? ` ${code}` : ''}, got ${e.status} ${e.body?.code ?? ''}: ${e.body?.message ?? e.message}`);
    return e;
  }
  throw new Error(`Expected HTTP ${status}${code ? ` ${code}` : ''}, but the call succeeded`);
}
