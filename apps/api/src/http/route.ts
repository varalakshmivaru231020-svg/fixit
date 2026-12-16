/**
 * Route wrapper. Every handler runs inside one database transaction with a unit-of-work store.
 *
 *   route('post', '/me/bookings', async (ctx) => { ... return booking; })
 *
 * - Return a value -> 200 JSON (or ctx.status(201)). Return undefined -> 204.
 * - Throw via fail()/notFound()/validation()/... -> `{ code, message, details }`, transaction rolled back.
 * - failAfterSaving() -> same error response, but changes made so far are committed (e.g. OTP attempt counters).
 * - `Idempotency-Key` header: the first response is stored and replayed for the same caller, method and path.
 * - Optimistic-concurrency conflicts retry the handler (up to 3 runs), so handlers must keep side effects
 *   outside the database in ctx.afterCommit().
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config';
import type { Database } from '../db/driver';
import type { Services } from '../services';
import { ConcurrencyError, createStore, type AppStore, type ListInput } from '../store/store';
import { verifyAccessToken, type Principal } from '../auth/tokens';
import { ApiFailure, fail } from './errors';

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface UploadedFile { fieldName: string; fileName: string; contentType: string; data: Buffer; size: number }
export interface FormDataLike { fields: Record<string, string>; files: Record<string, UploadedFile>; get(name: string): string | undefined; file(name: string): UploadedFile | undefined }

export interface Deps { cfg: Config; db: Database; services: Services; log: { info(msg: string): void; warn(msg: string): void; error(obj: unknown, msg?: string): void } }

export interface Ctx {
  store: AppStore;
  cfg: Config;
  services: Services;
  /** Authenticated caller from the access token, or null. Use the require*() guards in handlers. */
  principal: Principal | null;
  method: string;
  url: URL;
  ip: string;
  params: Record<string, string>;
  param(name: string): string;
  query(name: string): string | undefined;
  queryNum(name: string): number | undefined;
  queryBool(name: string): boolean | undefined;
  header(name: string): string | undefined;
  /** page, pageSize (1..200, default 20), sort, q from the query string. */
  listQuery(): ListInput;
  body<T = Record<string, unknown>>(): Promise<T>;
  /** The JSON request body exactly as received (for webhook signature checks); empty for other content types. */
  rawBody(): string;
  formData(): Promise<FormDataLike>;
  /** Override the success status code (default 200, or 204 when the handler returns undefined). */
  status(code: number): void;
  /** Runs once after the transaction commits. Put SMS, email, push and other external calls here. */
  afterCommit(fn: () => void | Promise<void>): void;
}

export type Handler = (ctx: Ctx) => unknown | Promise<unknown>;
export interface RouteOptions {
  /** Requests per minute per IP for this route (auth endpoints). */
  rateLimit?: number;
  /** Max multipart file size in bytes (default 8 MB). */
  maxFileBytes?: number;
}
export interface RouteDef { method: Method; path: string; handler: Handler; opts: RouteOptions }

export function route(method: Method, path: string, handler: Handler, opts: RouteOptions = {}): RouteDef {
  return { method, path, handler, opts };
}

/** Error whose pending store changes are committed before the error response is sent. */
export class PersistedFailure extends ApiFailure {}
export function failAfterSaving(status: number, code: string, message: string, details?: Record<string, string[]>): never {
  throw new PersistedFailure(status, code, message, details);
}

export const BASE_PATH = '/api/v1';
const MAX_ATTEMPTS = 3;

function errorBody(e: ApiFailure) { return { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) }; }

async function readMultipart(req: FastifyRequest, maxBytes: number): Promise<FormDataLike> {
  const fields: Record<string, string> = {};
  const files: Record<string, UploadedFile> = {};
  if (!req.isMultipart()) return { fields, files, get: () => undefined, file: () => undefined };
  for await (const part of req.parts({ limits: { fileSize: maxBytes, files: 5 } })) {
    if (part.type === 'file') {
      const data = await part.toBuffer().catch(() => null);
      if (data === null || part.file.truncated) fail(413, 'FILE_TOO_LARGE', `File must be smaller than ${Math.round(maxBytes / 1024 / 1024)} MB`, { [part.fieldname]: ['File too large'] });
      files[part.fieldname] = { fieldName: part.fieldname, fileName: part.filename ?? 'upload', contentType: part.mimetype, data, size: data.length };
    } else {
      fields[part.fieldname] = String(part.value ?? '');
    }
  }
  return { fields, files, get: (n) => fields[n], file: (n) => files[n] };
}

export function registerRoutes(app: FastifyInstance, deps: Deps, routes: RouteDef[]): void {
  for (const r of routes) {
    app.route({
      method: r.method.toUpperCase() as 'GET',
      url: `${BASE_PATH}${r.path}`,
      // Rate limits are off in tests, where one IP signs in many times.
      config: r.opts.rateLimit && deps.cfg.env !== 'test' ? { rateLimit: { max: r.opts.rateLimit, timeWindow: '1 minute' } } : { rateLimit: false },
      handler: (req, reply) => run(deps, r, req, reply),
    });
  }
}

async function run(deps: Deps, r: RouteDef, req: FastifyRequest, reply: FastifyReply) {
  const { cfg, db, services } = deps;
  const url = new URL(req.url, 'http://local');
  const params = (req.params ?? {}) as Record<string, string>;
  const principal = await verifyAccessToken(cfg, req.headers.authorization);
  const idemHeader = req.headers['idempotency-key'];
  const idemKey = typeof idemHeader === 'string' && idemHeader.length > 0 && idemHeader.length <= 200 ? idemHeader : null;
  const idemScope = `${req.method} ${url.pathname} ${principal ? `${principal.type}:${principal.id}` : 'anon'}`;
  let form: FormDataLike | null = null;

  for (let attempt = 1; ; attempt++) {
    const hooks: (() => void | Promise<void>)[] = [];
    let status = 200;
    try {
      const outcome = await db.transaction(async (q) => {
        if (idemKey) {
          const hit = await q.query<{ status: number; body: unknown }>('SELECT status, body FROM idempotency_keys WHERE key = $1 AND scope = $2', [idemKey, idemScope]);
          const row = hit.rows[0];
          if (row) return { status: row.status, body: row.body, replay: true as const };
        }
        const store = createStore(q);
        const ctx: Ctx = {
          store, cfg, services, principal, method: req.method, url, ip: req.ip, params,
          param: (name) => params[name] ?? '',
          query: (name) => { const v = url.searchParams.get(name); return v === null || v === '' ? undefined : v; },
          queryNum: (name) => { const v = url.searchParams.get(name); if (v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; },
          queryBool: (name) => { const v = url.searchParams.get(name); if (v === null || v === '') return undefined; return v === 'true' || v === '1'; },
          header: (name) => { const v = req.headers[name.toLowerCase()]; return Array.isArray(v) ? v[0] : v; },
          listQuery: () => {
            const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
            const pageSize = Math.min(200, Math.max(1, Number(url.searchParams.get('pageSize') ?? 20) || 20));
            return { page, pageSize, sort: url.searchParams.get('sort') ?? undefined, q: url.searchParams.get('q')?.trim() || undefined };
          },
          body: async <T,>() => (req.body && typeof req.body === 'object' ? (structuredClone(req.body) as T) : ({} as T)),
          rawBody: () => (req as FastifyRequest & { rawBody?: string }).rawBody ?? '',
          formData: async () => (form ??= await readMultipart(req, r.opts.maxFileBytes ?? 8 * 1024 * 1024)),
          status: (code) => { status = code; },
          afterCommit: (fn) => { hooks.push(fn); },
        };
        let result: unknown;
        let failure: ApiFailure | null = null;
        try {
          result = await r.handler(ctx);
        } catch (e) {
          if (!(e instanceof PersistedFailure)) throw e;
          failure = e;
        }
        await store.flush();
        if (failure) return { status: failure.status, body: errorBody(failure), replay: false as const };
        const finalStatus = result === undefined ? 204 : status;
        if (idemKey) {
          await q.query('INSERT INTO idempotency_keys (key, scope, status, body) VALUES ($1, $2, $3, $4::jsonb)', [idemKey, idemScope, finalStatus, result === undefined ? null : JSON.stringify(result)]);
        }
        return { status: finalStatus, body: result, replay: false as const };
      });
      if (!outcome.replay) {
        for (const h of hooks) {
          try { await h(); } catch (e) { deps.log.error(e, `afterCommit hook failed for ${req.method} ${url.pathname}`); }
        }
      }
      if (outcome.status === 204 || outcome.body === undefined || outcome.body === null) return reply.code(outcome.status === 200 ? 204 : outcome.status).send();
      return reply.code(outcome.status).send(outcome.body);
    } catch (e) {
      if (e instanceof ConcurrencyError && attempt < MAX_ATTEMPTS) continue;
      if (e instanceof ApiFailure) return reply.code(e.status).send(errorBody(e));
      if (e instanceof ConcurrencyError) return reply.code(409).send({ code: 'CONFLICT', message: 'This record was changed by someone else. Please retry.' });
      const pgCode = (e as { code?: string }).code;
      if (pgCode === '23505') {
        // Unique violation: duplicate key, or two requests racing on the same idempotency key.
        if (idemKey && attempt < MAX_ATTEMPTS) continue;
        return reply.code(409).send({ code: 'DUPLICATE', message: 'A record with the same unique value already exists.' });
      }
      deps.log.error(e, `Unhandled error in ${req.method} ${url.pathname}`);
      return reply.code(500).send({ code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' });
    }
  }
}
