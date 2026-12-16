/** Builds the Fastify application: plugins, error format, routes, health and private file download. */
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { loadConfig, type Config } from './config';
import { openDatabase, type Database } from './db/driver';
import { migrate } from './db/schema';
import { BASE_PATH, registerRoutes, type Deps, type RouteDef } from './http/route';
import { routes as allRoutes } from './modules';
import { createServices, type Services } from './services';
import { startJobs } from './jobs';
import { isEmpty, seedDatabase } from './seed';

export interface BuiltApp { app: FastifyInstance; db: Database; cfg: Config; services: Services; deps: Deps; close(): Promise<void> }

export interface BuildOptions {
  config?: Partial<Config>;
  /** Use an existing database (tests). */
  db?: Database;
  /** Extra routes (tests). */
  extraRoutes?: RouteDef[];
  services?: Partial<Services>;
}

const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', csv: 'text/csv; charset=utf-8', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export async function buildApp(opts: BuildOptions = {}): Promise<BuiltApp> {
  const cfg = loadConfig(opts.config);
  const app = Fastify({
    logger: cfg.logLevel === 'silent' ? false : { level: cfg.logLevel, redact: ['req.headers.authorization', 'req.headers.cookie'] },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  });

  const db = opts.db ?? (await openDatabase(cfg));
  await migrate(db);
  if (cfg.seedOnEmpty && (await isEmpty(db))) {
    await seedDatabase(db, cfg);
    app.log.info('Loaded demo data into the empty database');
  }

  const log: Deps['log'] = {
    info: (msg) => app.log.info(msg),
    warn: (msg) => app.log.warn(msg),
    error: (obj, msg) => app.log.error(obj as object, msg),
  };
  const services: Services = { ...createServices(cfg, (m) => app.log.info(m)), ...opts.services };
  const deps: Deps = { cfg, db, services, log };

  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || cfg.corsOrigins.includes(origin) || cfg.corsOrigins.includes('*')),
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'Accept'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => ({ statusCode: 429, code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and try again shortly.' }),
  });
  await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 5, fields: 20 } });

  // The typed client sends no body on some POSTs; accept an empty JSON body as {}.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const text = typeof body === 'string' ? body.trim() : '';
    // Webhook signatures are computed over the exact bytes sent, so the raw text is kept alongside the parsed body.
    (req as typeof req & { rawBody?: string }).rawBody = typeof body === 'string' ? body : '';
    if (!text) return done(null, {});
    try { done(null, JSON.parse(text)); }
    catch { const err = new Error('Request body is not valid JSON') as Error & { statusCode: number }; err.statusCode = 400; done(err); }
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, _req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500;
    if (status >= 500) app.log.error(err);
    if (status === 429) return reply.code(429).send({ code: 'RATE_LIMITED', message: err.message || 'Too many requests' });
    if (status === 413) return reply.code(413).send({ code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large' });
    return reply.code(status).send({ code: status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST', message: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
  });
  app.setNotFoundHandler((req, reply) => reply.code(404).send({ code: 'NOT_FOUND', message: `No route for ${req.method} ${req.url.split('?')[0]}` }));

  app.get('/health', { config: { rateLimit: false } }, async (_req, reply) => {
    try { await db.query('SELECT 1'); return { status: 'ok', database: db.kind }; }
    catch { return reply.code(503).send({ status: 'unavailable' }); }
  });

  // Private files (KYC, job photos, invoices) are reachable only through signed, expiring URLs.
  app.get(`${BASE_PATH}/files/*`, { config: { rateLimit: false } }, async (req, reply) => {
    const key = (req.params as { '*': string })['*'];
    const { expires, sig } = req.query as { expires?: string; sig?: string };
    if (!key || !services.storage.verifySignature(key, String(expires ?? ''), String(sig ?? ''))) return reply.code(403).send({ code: 'FORBIDDEN', message: 'This link is invalid or has expired' });
    const data = await services.storage.get(key);
    if (!data) return reply.code(404).send({ code: 'NOT_FOUND', message: 'File not found' });
    const ext = key.split('.').pop()?.toLowerCase() ?? '';
    return reply.header('Content-Type', CONTENT_TYPES[ext] ?? 'application/octet-stream').header('Cache-Control', 'private, max-age=300').header('X-Content-Type-Options', 'nosniff').send(data);
  });

  registerRoutes(app, deps, [...allRoutes, ...(opts.extraRoutes ?? [])]);

  const stopJobs = cfg.runJobs ? startJobs(deps) : () => undefined;
  return {
    app, db, cfg, services, deps,
    async close() { stopJobs(); await app.close(); if (!opts.db) await db.close(); },
  };
}
