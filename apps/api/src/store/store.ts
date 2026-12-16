/**
 * Unit of work over one database transaction.
 *
 * Usage inside a request handler (ctx.store):
 *
 *   const b = await store.bookings.get(id);      // loaded once per request (identity map)
 *   b.status = 'CONFIRMED';                      // mutate the document in place
 *   store.notifications.add(n, { owner: userId });
 *   // nothing else to do: changes are written when the handler returns
 *
 * Rules:
 *  - Documents returned by get/find/list are tracked. Mutating them is how you update.
 *  - Pending changes are flushed before every query and at the end of the request, so queries
 *    always see your own writes.
 *  - Updates are optimistic: each row has a version; a concurrent change makes the flush throw
 *    ConcurrencyError and the route wrapper retries the whole handler.
 *  - `where` filters use projected columns only (see collections.ts), plus `id` and `owner`.
 */
import type { Paginated } from '@fixit/api-client';
import type { Queryable } from '../db/driver';
import { collections, type CollectionDef, type CollectionName, type Collections, type DocOf, type KvShape } from './collections';

export class ConcurrencyError extends Error {
  constructor(table: string, id: string) { super(`Concurrent update on ${table}/${id}`); this.name = 'ConcurrencyError'; }
}

type Scalar = string | number | boolean | Date | null;
export type Cond =
  | Scalar
  | readonly Scalar[]
  | { ne?: Scalar; gt?: Scalar; gte?: Scalar; lt?: Scalar; lte?: Scalar; like?: string; has?: string; hasAny?: readonly string[]; isNull?: boolean; notIn?: readonly Scalar[] };
export type Where = Record<string, Cond | undefined>;

export interface FindOptions {
  /** "field:asc|desc" (API field name or column); default newest first. */
  sort?: string;
  limit?: number;
  offset?: number;
}
export interface ListInput { page: number; pageSize: number; sort?: string; q?: string }

interface Tracked { id: string; owner: string | null; doc: unknown; snapshot: string | null; version: number; state: 'clean' | 'new' | 'removed' }

const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const SAFE_PATH = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;

/** Lower-cased string/number leaves up to depth 2, mirroring the mock's textMatch. */
export function searchText(doc: unknown): string {
  const out: string[] = [];
  const visit = (v: unknown, depth: number) => {
    if (v === null || v === undefined) return;
    if (typeof v === 'string') { out.push(v.toLowerCase()); return; }
    if (typeof v === 'number') { out.push(String(v)); return; }
    if (depth >= 2) return;
    if (Array.isArray(v)) { for (const x of v) visit(x, depth + 1); return; }
    if (typeof v === 'object') for (const x of Object.values(v as Record<string, unknown>)) visit(x, depth + 1);
  };
  visit(doc, 0);
  return out.join(' \u0001 ').slice(0, 20_000);
}

export class Collection<D> {
  private tracked = new Map<string, Tracked>();
  constructor(private uow: Store, readonly def: CollectionDef<D>) {}

  private get t() { return this.def.table; }

  private track(row: { id: string; owner_id: string | null; doc: D; version: number }): D {
    const existing = this.tracked.get(row.id);
    if (existing) return existing.doc as D;
    this.tracked.set(row.id, { id: row.id, owner: row.owner_id, doc: row.doc, snapshot: JSON.stringify(row.doc), version: row.version, state: 'clean' });
    return row.doc;
  }

  private buildWhere(where: Where | undefined, params: unknown[], q?: string): string {
    const parts: string[] = [];
    const p = (v: unknown) => { params.push(v instanceof Date ? v.toISOString() : v); return `$${params.length}`; };
    for (const [key, cond] of Object.entries(where ?? {})) {
      if (cond === undefined) continue;
      const col = key === 'owner' ? 'owner_id' : key === 'id' ? 'id' : snake(key);
      if (col !== 'id' && col !== 'owner_id' && !(col in this.def.columns)) throw new Error(`${this.t}: "${key}" is not a projected column`);
      const isArrayCol = this.def.columns[col]?.type === 'text[]';
      if (cond === null) { parts.push(`${col} IS NULL`); continue; }
      if (Array.isArray(cond)) {
        if (cond.length === 0) { parts.push('FALSE'); continue; }
        parts.push(`${col} IN (${cond.map((v) => p(v)).join(', ')})`);
        continue;
      }
      if (typeof cond === 'object' && !(cond instanceof Date)) {
        const c = cond as Exclude<Cond, Scalar | readonly Scalar[]>;
        if (c.ne !== undefined) parts.push(c.ne === null ? `${col} IS NOT NULL` : `(${col} IS NULL OR ${col} <> ${p(c.ne)})`);
        if (c.gt !== undefined) parts.push(`${col} > ${p(c.gt)}`);
        if (c.gte !== undefined) parts.push(`${col} >= ${p(c.gte)}`);
        if (c.lt !== undefined) parts.push(`${col} < ${p(c.lt)}`);
        if (c.lte !== undefined) parts.push(`${col} <= ${p(c.lte)}`);
        if (c.like !== undefined) parts.push(`lower(${col}) LIKE ${p(`%${c.like.toLowerCase()}%`)}`);
        if (c.isNull !== undefined) parts.push(c.isNull ? `${col} IS NULL` : `${col} IS NOT NULL`);
        if (c.notIn !== undefined && c.notIn.length) parts.push(`(${col} IS NULL OR ${col} NOT IN (${c.notIn.map((v) => p(v)).join(', ')}))`);
        if (c.has !== undefined) { if (!isArrayCol) throw new Error(`${this.t}.${col} is not an array column`); parts.push(`${p(c.has)} = ANY(${col})`); }
        if (c.hasAny !== undefined) {
          if (!isArrayCol) throw new Error(`${this.t}.${col} is not an array column`);
          if (c.hasAny.length === 0) parts.push('FALSE');
          else parts.push(`${col} && ARRAY(SELECT jsonb_array_elements_text(${p(JSON.stringify(c.hasAny))}::jsonb))`);
        }
        continue;
      }
      parts.push(`${col} = ${p(cond)}`);
    }
    if (q) {
      if (this.def.searchable) parts.push(`search LIKE ${p(`%${q.toLowerCase()}%`)}`);
      else parts.push(`lower(doc::text) LIKE ${p(`%${q.toLowerCase()}%`)}`);
    }
    return parts.length ? `WHERE ${parts.join(' AND ')}` : '';
  }

  private orderBy(sort: string | undefined, params: unknown[]): string {
    if (!sort) return 'ORDER BY seq DESC';
    const [field, dirRaw] = sort.split(':');
    if (!field || !SAFE_PATH.test(field)) return 'ORDER BY seq DESC';
    const dir = dirRaw === 'asc' ? 'ASC' : 'DESC';
    if (field === 'seq') return `ORDER BY seq ${dir}`;
    const col = snake(field);
    if (col in this.def.columns && this.def.columns[col]?.type !== 'text[]') return `ORDER BY ${col} ${dir} NULLS LAST, seq ${dir}`;
    params.push(JSON.stringify(field.split('.')));
    // jsonb ordering compares numbers numerically and strings lexicographically.
    return `ORDER BY doc #> ARRAY(SELECT jsonb_array_elements_text($${params.length}::jsonb)) ${dir} NULLS LAST, seq ${dir}`;
  }

  /** Load by id. Returns undefined when missing or removed in this request. */
  async get(id: string | undefined | null): Promise<D | undefined> {
    if (!id) return undefined;
    const hit = this.tracked.get(id);
    if (hit) return hit.state === 'removed' ? undefined : (hit.doc as D);
    await this.uow.flush();
    const res = await this.uow.q.query<{ id: string; owner_id: string | null; doc: D; version: number }>(`SELECT id, owner_id, doc, version FROM ${this.t} WHERE id = $1`, [id]);
    const row = res.rows[0];
    return row ? this.track(row) : undefined;
  }

  /** First match or undefined. */
  async findOne(where: Where, opts: FindOptions = {}): Promise<D | undefined> {
    return (await this.find(where, { ...opts, limit: 1 }))[0];
  }

  /** All matches (newest first unless sorted). Use `limit` for large collections. */
  async find(where?: Where, opts: FindOptions = {}): Promise<D[]> {
    await this.uow.flush();
    const params: unknown[] = [];
    const w = this.buildWhere(where, params);
    const o = this.orderBy(opts.sort, params);
    const lim = opts.limit !== undefined ? ` LIMIT ${Math.max(0, Math.floor(opts.limit))}` : '';
    const off = opts.offset ? ` OFFSET ${Math.max(0, Math.floor(opts.offset))}` : '';
    const res = await this.uow.q.query<{ id: string; owner_id: string | null; doc: D; version: number }>(`SELECT id, owner_id, doc, version FROM ${this.t} ${w} ${o}${lim}${off}`, params);
    return res.rows.map((r) => this.track(r)).filter((_, i) => this.tracked.get(res.rows[i]!.id)?.state !== 'removed');
  }

  /** Everything in the collection. Only for small reference collections. */
  all(opts: FindOptions = {}): Promise<D[]> { return this.find(undefined, opts); }

  async count(where?: Where, q?: string): Promise<number> {
    await this.uow.flush();
    const params: unknown[] = [];
    const w = this.buildWhere(where, params, q);
    const res = await this.uow.q.query<{ n: number | string }>(`SELECT count(*) AS n FROM ${this.t} ${w}`, params);
    return Number(res.rows[0]?.n ?? 0);
  }

  /** SQL-paginated list: filters, free-text `q`, sort, page. */
  async list(input: ListInput, where?: Where): Promise<Paginated<D>> {
    await this.uow.flush();
    const params: unknown[] = [];
    const w = this.buildWhere(where, params, input.q);
    const total = Number((await this.uow.q.query<{ n: number | string }>(`SELECT count(*) AS n FROM ${this.t} ${w}`, params)).rows[0]?.n ?? 0);
    const o = this.orderBy(input.sort, params);
    const res = await this.uow.q.query<{ id: string; owner_id: string | null; doc: D; version: number }>(
      `SELECT id, owner_id, doc, version FROM ${this.t} ${w} ${o} LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}`, params,
    );
    return { items: res.rows.map((r) => this.track(r)), page: input.page, pageSize: input.pageSize, total };
  }

  /** Queue an insert. The returned document is tracked; later mutations are saved too. */
  add(doc: D, key: { id?: string; owner?: string | null } = {}): D {
    const id = key.id ?? this.def.idOf?.(doc);
    if (!id) throw new Error(`${this.t}: add() needs an id`);
    const prev = this.tracked.get(id);
    if (prev && prev.state === 'removed') {
      // remove + add in one request becomes an update of the existing row.
      this.tracked.set(id, { ...prev, doc, owner: key.owner ?? prev.owner, state: 'clean', snapshot: prev.snapshot === null ? null : '\u0000changed' });
      return doc;
    }
    if (prev) throw new Error(`${this.t}: ${id} is already loaded; mutate it instead of adding`);
    this.tracked.set(id, { id, owner: key.owner ?? null, doc, snapshot: null, version: 0, state: 'new' });
    return doc;
  }

  /** Insert or replace by id (for keyed singletons such as carts). */
  async put(id: string, doc: D, owner?: string | null): Promise<D> {
    const existing = await this.get(id);
    if (existing === undefined) return this.add(doc, { id, owner });
    const tr = this.tracked.get(id)!;
    tr.doc = doc;
    if (owner !== undefined) tr.owner = owner;
    return doc;
  }

  /** Queue a delete. Accepts an id or a tracked document. */
  remove(target: string | D): void {
    const id = typeof target === 'string' ? target : this.idOfTracked(target);
    if (!id) return;
    const tr = this.tracked.get(id);
    if (tr) {
      if (tr.state === 'new') this.tracked.delete(id); else tr.state = 'removed';
    } else {
      this.tracked.set(id, { id, owner: null, doc: null, snapshot: null, version: -1, state: 'removed' });
    }
  }

  private idOfTracked(doc: D): string | undefined {
    for (const tr of this.tracked.values()) if (tr.doc === doc) return tr.id;
    return this.def.idOf?.(doc);
  }

  private columnValues(doc: D): { names: string[]; values: unknown[] } {
    const projected = this.def.project(doc);
    const names: string[] = [];
    const values: unknown[] = [];
    for (const [name, col] of Object.entries(this.def.columns)) {
      names.push(name);
      const v = projected[name];
      if (v === undefined || v === null) values.push(null);
      else if (col.type === 'text[]') values.push(JSON.stringify(v));
      else if (v instanceof Date) values.push(v.toISOString());
      else values.push(v);
    }
    return { names, values };
  }

  private placeholder(colName: string, n: number): string {
    return this.def.columns[colName]?.type === 'text[]' ? `ARRAY(SELECT jsonb_array_elements_text($${n}::jsonb))` : `$${n}`;
  }

  /** Write pending inserts, updates and deletes. Called by the store. */
  async flush(): Promise<void> {
    for (const tr of [...this.tracked.values()]) {
      if (tr.state === 'removed') {
        await this.uow.q.query(`DELETE FROM ${this.t} WHERE id = $1`, [tr.id]);
        this.tracked.delete(tr.id);
        continue;
      }
      const json = JSON.stringify(tr.doc);
      if (tr.state === 'clean' && json === tr.snapshot) continue;
      const doc = tr.doc as D;
      const { names, values } = this.columnValues(doc);
      const search = this.def.searchable ? searchText(doc) : null;
      if (tr.state === 'new') {
        const cols = ['id', 'owner_id', 'doc', 'search', ...names];
        const params = [tr.id, tr.owner, json, search, ...values];
        const ph = cols.map((c, i) => (c === 'doc' ? `$${i + 1}::jsonb` : this.placeholder(c, i + 1)));
        await this.uow.q.query(`INSERT INTO ${this.t} (${cols.join(', ')}) VALUES (${ph.join(', ')})`, params);
        tr.version = 1;
      } else {
        const sets = ['doc = $3::jsonb', 'search = $4', 'owner_id = $5', 'version = version + 1', 'row_updated_at = now()', ...names.map((n, i) => `${n} = ${this.placeholder(n, i + 6)}`)];
        const res = await this.uow.q.query(`UPDATE ${this.t} SET ${sets.join(', ')} WHERE id = $1 AND version = $2`, [tr.id, tr.version, json, search, tr.owner, ...values]);
        if (res.rowCount === 0) throw new ConcurrencyError(this.t, tr.id);
        tr.version += 1;
      }
      tr.state = 'clean';
      tr.snapshot = json;
    }
  }

  /** Re-write projected columns and search text for every row (after a collection definition change). */
  async reproject(): Promise<number> {
    const rows = (await this.uow.q.query<{ id: string; doc: D }>(`SELECT id, doc FROM ${this.t}`)).rows;
    for (const r of rows) {
      const { names, values } = this.columnValues(r.doc);
      const sets = ['search = $2', ...names.map((n, i) => `${n} = ${this.placeholder(n, i + 3)}`)];
      await this.uow.q.query(`UPDATE ${this.t} SET ${sets.join(', ')} WHERE id = $1`, [r.id, this.def.searchable ? searchText(r.doc) : null, ...values]);
    }
    return rows.length;
  }
}

type CollectionMap = { [K in CollectionName]: Collection<DocOf<K>> };

export class Store {
  private colls = new Map<string, Collection<unknown>>();
  private kvCache = new Map<string, { value: unknown; snapshot: string }>();
  private flushing = false;

  constructor(readonly q: Queryable) {}

  collection<K extends CollectionName>(name: K): Collection<DocOf<K>> {
    let c = this.colls.get(name);
    if (!c) { c = new Collection<unknown>(this, collections[name] as unknown as CollectionDef<unknown>); this.colls.set(name, c); }
    return c as unknown as Collection<DocOf<K>>;
  }

  /** Write every pending change. Safe to call repeatedly. */
  async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      for (const c of this.colls.values()) await c.flush();
      for (const [key, entry] of this.kvCache) {
        const json = JSON.stringify(entry.value);
        if (json === entry.snapshot) continue;
        await this.q.query(`INSERT INTO kv (key, doc) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET doc = EXCLUDED.doc, updated_at = now()`, [key, json]);
        entry.snapshot = json;
      }
    } finally {
      this.flushing = false;
    }
  }

  /** Singleton document (settings, secrets, faqs). The returned object is tracked: mutate it to update. */
  async kv<K extends keyof KvShape>(key: K): Promise<KvShape[K]> {
    const hit = this.kvCache.get(key);
    if (hit) return hit.value as KvShape[K];
    const res = await this.q.query<{ doc: KvShape[K] }>('SELECT doc FROM kv WHERE key = $1', [key]);
    const value = res.rows[0]?.doc;
    if (value === undefined) throw new Error(`kv "${key}" is not initialised; run the seed`);
    this.kvCache.set(key, { value, snapshot: JSON.stringify(value) });
    return value;
  }

  async setKv<K extends keyof KvShape>(key: K, value: KvShape[K]): Promise<void> {
    this.kvCache.set(key, { value, snapshot: '\u0000unset' });
  }

  /** Atomic, gap-tolerant counter (booking and order references). */
  async nextCounter(name: string, start = 1): Promise<number> {
    const res = await this.q.query<{ value: number | string }>(
      `INSERT INTO counters (name, value) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = counters.value + 1 RETURNING value`, [name, start],
    );
    return Number(res.rows[0]!.value);
  }

  /** Raw SQL for aggregates and reports. Flushes first so it sees pending writes. */
  async sql<R = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<R[]> {
    await this.flush();
    return (await this.q.query<R>(text, params)).rows;
  }
}

/** Store with a typed property per collection: store.bookings, store.customers, ... */
export type AppStore = Store & CollectionMap;

export function createStore(q: Queryable): AppStore {
  const store = new Store(q);
  return new Proxy(store, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && prop in collections) return target.collection(prop as CollectionName);
      return Reflect.get(target, prop, receiver);
    },
  }) as AppStore;
}

export type { Collections };
