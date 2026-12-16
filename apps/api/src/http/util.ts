/**
 * Shared helpers: pagination over arrays, dates, ids, small utilities.
 * Date helpers use the process timezone, which server.ts pins to the business timezone (Asia/Kolkata).
 */
import { randomBytes } from 'node:crypto';
import type { Paginated } from '@fixit/api-client';
import type { ListInput } from '../store/store';

/* ---------------- Pagination / search / sort (for in-memory lists) ---------------- */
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

/** Paginate an array already in memory. Prefer store.<collection>.list() for large collections. */
export function paginate<T>(items: T[], input: ListInput, opts: { search?: (item: T, q: string) => boolean } = {}): Paginated<T> {
  const { page, pageSize, sort, q } = input;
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
/** Inclusive [from, to] bounds as Dates for SQL range filters; undefined when not given. */
export function rangeBounds(from?: string, to?: string): { gte?: Date; lte?: Date } {
  const out: { gte?: Date; lte?: Date } = {};
  if (from) out.gte = parseDate(from, new Date(0));
  if (to) out.lte = /^\d{4}-\d{2}-\d{2}$/.test(to) ? endOfDay(parseDate(to, new Date())) : parseDate(to, new Date());
  return out;
}
export const isSameDay = (a: Date | string, b: Date | string) => dateKey(a) === dateKey(b);
export function monthKey(d: Date | string) { return dateKey(d).slice(0, 7); }
export function weekKey(d: Date | string) { const x = startOfDay(d); x.setDate(x.getDate() - x.getDay()); return dateKey(x); }

/* ---------------- Ids ---------------- */
/** Opaque, unguessable id: `<prefix>_<time36><random>`; roughly time-ordered. */
export function uid(prefix: string) { return `${prefix}_${Date.now().toString(36)}${randomBytes(6).toString('hex')}`; }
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
/** Detached copy: use when a response must differ from the stored document (e.g. hiding a field). */
export const clone = <T,>(v: T): T => structuredClone(v);
