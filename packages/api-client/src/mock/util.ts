/**
 * Shared helpers for the mock API: routing wrapper, errors, pagination, PRNG, dates, auth tokens.
 */
import { http, HttpResponse, type HttpHandler, type JsonBodyType } from 'msw';
import type { Paginated } from '../types';

export const BASE = '*/api/v1';
export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/* ---------------- Errors ---------------- */
export class MockError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, string[]>) {
    super(message);
    this.name = 'MockError';
  }
}
export function fail(status: number, code: string, message: string, details?: Record<string, string[]>): never {
  throw new MockError(status, code, message, details);
}
// Function declarations (not arrow consts) so TypeScript narrows after a call, e.g. `if (!x) notFound('X'); x.id`.
export function notFound(what: string): never { return fail(404, 'NOT_FOUND', `${what} not found`); }
export function unauthorized(message = 'Authentication required'): never { return fail(401, 'UNAUTHORIZED', message); }
export function forbidden(message = 'You do not have permission to perform this action'): never { return fail(403, 'FORBIDDEN', message); }
export function validation(message: string, details?: Record<string, string[]>): never { return fail(422, 'VALIDATION_ERROR', message, details); }
export function conflict(code: string, message: string, details?: Record<string, string[]>): never { return fail(409, code, message, details); }

/* ---------------- Latency ---------------- */
const latency = { min: 150, max: 400 };
/** Override the simulated network latency (ms). Use `setLatency(0, 0)` in tests. */
export function setLatency(min: number, max: number) { latency.min = min; latency.max = Math.max(min, max); }
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* ---------------- Idempotency ---------------- */
const idempotencyCache = new Map<string, { status: number; body: unknown }>();
export function clearIdempotencyCache() { idempotencyCache.clear(); }

/* ---------------- Route wrapper ---------------- */
export interface Ctx {
  request: Request;
  url: URL;
  params: Record<string, string>;
  param(name: string): string;
  query(name: string): string | undefined;
  queryNum(name: string): number | undefined;
  queryBool(name: string): boolean | undefined;
  body<T = Record<string, unknown>>(): Promise<T>;
  formData(): Promise<FormData>;
  /** Override the success status code (default 200, or 204 when the handler returns undefined). */
  status(code: number): void;
}

function respond(status: number, body: unknown) {
  if (status === 204 || body === undefined) return new HttpResponse(null, { status: 204 });
  return HttpResponse.json(body as JsonBodyType, { status });
}

export function route(method: Method, path: string, fn: (ctx: Ctx) => unknown | Promise<unknown>): HttpHandler {
  return http[method](`${BASE}${path}`, async ({ request, params }) => {
    await sleep(latency.min + Math.random() * (latency.max - latency.min));
    const url = new URL(request.url);
    const idemKey = request.headers.get('Idempotency-Key');
    const cacheKey = idemKey ? `${request.method} ${url.pathname} ${idemKey}` : null;
    if (cacheKey) {
      const hit = idempotencyCache.get(cacheKey);
      if (hit) return respond(hit.status, hit.body);
    }
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) flat[k] = Array.isArray(v) ? v.join('/') : String(v);
    let status = 200;
    const ctx: Ctx = {
      request, url, params: flat,
      param: (name) => flat[name] ?? '',
      query: (name) => { const v = url.searchParams.get(name); return v === null || v === '' ? undefined : v; },
      queryNum: (name) => { const v = url.searchParams.get(name); if (v === null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; },
      queryBool: (name) => { const v = url.searchParams.get(name); if (v === null || v === '') return undefined; return v === 'true' || v === '1'; },
      body: async <T,>() => { try { return (await request.clone().json()) as T; } catch { return {} as T; } },
      formData: () => request.formData(),
      status: (code) => { status = code; },
    };
    try {
      const result = await fn(ctx);
      const finalStatus = result === undefined ? 204 : status;
      if (cacheKey) idempotencyCache.set(cacheKey, { status: finalStatus, body: result });
      return respond(finalStatus, result);
    } catch (e) {
      if (e instanceof MockError) {
        return HttpResponse.json({ code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) }, { status: e.status });
      }
      console.error('[fixit-mock] unhandled error in', request.method, url.pathname, e);
      return HttpResponse.json({ code: 'INTERNAL_ERROR', message: e instanceof Error ? e.message : 'Unexpected error' }, { status: 500 });
    }
  });
}

/* ---------------- Auth tokens ---------------- */
export type PrincipalType = 'admin' | 'customer' | 'technician';
export interface Principal { type: PrincipalType; id: string }
export const tokenFor = (p: Principal) => `mock.${p.type}.${p.id}`;
export const refreshTokenFor = (p: Principal) => `mock.refresh.${p.type}.${p.id}`;
export function parsePrincipal(token: string | null | undefined): Principal | null {
  if (!token) return null;
  const m = /^(?:Bearer\s+)?mock\.(?:refresh\.)?(admin|customer|technician)\.(.+)$/.exec(token.trim());
  if (!m) return null;
  return { type: m[1] as PrincipalType, id: m[2] ?? '' };
}
export function principalOf(request: Request): Principal | null {
  return parsePrincipal(request.headers.get('Authorization'));
}

/* ---------------- Pagination / search / sort ---------------- */
export interface ListQuery { page: number; pageSize: number; sort?: string; q?: string }
export function listQuery(url: URL): ListQuery {
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(url.searchParams.get('pageSize') ?? 20) || 20));
  const sort = url.searchParams.get('sort') ?? undefined;
  const q = url.searchParams.get('q')?.trim() || undefined;
  return { page, pageSize, sort, q };
}

function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), obj);
}

/** Case-insensitive search across string/number leaves up to depth 2. */
export function textMatch(item: unknown, q: string): boolean {
  const needle = q.toLowerCase();
  const visit = (v: unknown, depth: number): boolean => {
    if (v === null || v === undefined) return false;
    if (typeof v === 'string') return v.toLowerCase().includes(needle);
    if (typeof v === 'number') return String(v).includes(needle);
    if (depth >= 2) return false;
    if (Array.isArray(v)) return v.some((x) => visit(x, depth + 1));
    if (typeof v === 'object') return Object.values(v as Record<string, unknown>).some((x) => visit(x, depth + 1));
    return false;
  };
  return visit(item, 0);
}

export function sortItems<T>(items: T[], sort?: string): T[] {
  if (!sort) return items;
  const [field, dirRaw] = sort.split(':');
  if (!field) return items;
  const dir = dirRaw === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const av = getPath(a, field);
    const bv = getPath(b, field);
    if (av === bv) return 0;
    if (av === undefined || av === null) return 1;
    if (bv === undefined || bv === null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av).localeCompare(String(bv)) * dir;
  });
}

export function paginate<T>(items: T[], url: URL, opts: { search?: (item: T, q: string) => boolean } = {}): Paginated<T> {
  const { page, pageSize, sort, q } = listQuery(url);
  let list = items;
  if (q) list = list.filter((it) => (opts.search ?? textMatch)(it, q));
  list = sortItems(list, sort);
  const start = (page - 1) * pageSize;
  return { items: list.slice(start, start + pageSize), page, pageSize, total: list.length };
}

/* ---------------- Dates ---------------- */
export const iso = (d: Date) => d.toISOString();
export const nowIso = () => new Date().toISOString();
export const addMinutes = (d: Date | string, m: number) => new Date(new Date(d).getTime() + m * 60_000);
export const addDays = (d: Date | string, n: number) => addMinutes(d, n * 24 * 60);
export function startOfDay(d: Date | string) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function endOfDay(d: Date | string) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }
/** Local YYYY-MM-DD. */
export function dateKey(d: Date | string) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
/** Parse YYYY-MM-DD (local) or any ISO string. */
export function parseDate(s: string | undefined | null, fallback: Date): Date {
  if (!s) return fallback;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? fallback : d;
}
export function inRange(at: string, from?: string, to?: string) {
  const t = new Date(at).getTime();
  if (from && t < parseDate(from, new Date(0)).getTime()) return false;
  if (to) {
    const end = /^\d{4}-\d{2}-\d{2}$/.test(to) ? endOfDay(parseDate(to, new Date())) : parseDate(to, new Date());
    if (t > end.getTime()) return false;
  }
  return true;
}
export const isSameDay = (a: Date | string, b: Date | string) => dateKey(a) === dateKey(b);
export function monthKey(d: Date | string) { return dateKey(d).slice(0, 7); }
export function weekKey(d: Date | string) { const x = startOfDay(d); x.setDate(x.getDate() - x.getDay()); return dateKey(x); }

/* ---------------- Ids ---------------- */
let counter = 1;
export function uid(prefix: string) { return `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}`; }
export function hashString(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ---------------- Misc ---------------- */
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
export const rupees = (r: number) => Math.round(r * 100);
export const formatInr = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const maskAccount = (acc: string) => `XXXX${acc.slice(-4)}`;
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
export const round1 = (n: number) => Math.round(n * 10) / 10;
export function groupBy<T, K extends string>(items: T[], key: (t: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const it of items) { const k = key(it); (out[k] ??= []).push(it); }
  return out;
}
/** Stable clone so callers can't mutate db records through responses. */
export const clone = <T,>(v: T): T => (typeof structuredClone === 'function' ? structuredClone(v) : (JSON.parse(JSON.stringify(v)) as T));

/* ---------------- PRNG (mulberry32) ---------------- */
export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(arr: readonly T[]): T;
  chance(p: number): boolean;
  shuffle<T>(arr: readonly T[]): T[];
  sample<T>(arr: readonly T[], n: number): T[];
  /** Weighted pick: entries of [value, weight]. */
  weighted<T>(entries: readonly (readonly [T, number])[]): T;
}
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng: Rng = {
    next,
    int: (min, max) => Math.floor(next() * (max - min + 1)) + min,
    pick: (arr) => { if (arr.length === 0) throw new Error('pick from empty array'); return arr[Math.floor(next() * arr.length)] as (typeof arr)[number]; },
    chance: (p) => next() < p,
    shuffle: (arr) => { const out = [...arr]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); const tmp = out[i] as (typeof out)[number]; out[i] = out[j] as (typeof out)[number]; out[j] = tmp; } return out; },
    sample: (arr, n) => rng.shuffle(arr).slice(0, n),
    weighted: (entries) => {
      const total = entries.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [v, w] of entries) { r -= w; if (r <= 0) return v; }
      return (entries[entries.length - 1] as (typeof entries)[number])[0];
    },
  };
  return rng;
}
