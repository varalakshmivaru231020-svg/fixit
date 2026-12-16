/**
 * Minimal database driver abstraction so the same SQL runs on:
 *  - PostgreSQL through node-postgres (staging/production), and
 *  - PGlite, a real Postgres engine compiled to WASM (development and tests, no install needed).
 */
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface QueryResult<R = Record<string, unknown>> { rows: R[]; rowCount: number }
export interface Queryable { query<R = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<R>> }
export interface Database extends Queryable {
  /** Runs fn inside BEGIN/COMMIT; rolls back when fn throws. */
  transaction<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  kind: 'postgres' | 'pglite';
}

export interface PostgresOptions {
  /** Confine every connection to this schema (search_path). Tests use one schema per file so they can share a server. */
  schema?: string;
}

export function createPostgres(url: string, opts: PostgresOptions = {}): Database {
  // int8 (bigint) values used here are paise totals and counters, all far below 2^53.
  pg.types.setTypeParser(20, (v) => Number(v));
  if (opts.schema && !/^[a-z_][a-z0-9_]*$/.test(opts.schema)) throw new Error(`Invalid schema name: ${opts.schema}`);
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX ?? 10),
    ...(opts.schema ? { options: `-c search_path=${opts.schema}` } : {}),
  });
  const wrap = (c: { query: (sql: string, params?: unknown[]) => Promise<pg.QueryResult> }): Queryable => ({
    async query<R>(sql: string, params?: unknown[]) {
      const res = await c.query(sql, params);
      return { rows: res.rows as R[], rowCount: res.rowCount ?? 0 };
    },
  });
  return {
    kind: 'postgres',
    query: wrap(pool).query,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        try { await client.query('ROLLBACK'); } catch { /* connection already broken */ }
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function createPglite(dataDir: string): Promise<Database> {
  const db = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  await db.waitReady;
  const fix = <R>(res: { rows: unknown[]; affectedRows?: number }): QueryResult<R> => ({ rows: res.rows as R[], rowCount: res.affectedRows ?? res.rows.length });
  return {
    kind: 'pglite',
    async query<R>(sql: string, params?: unknown[]) { return fix<R>(await db.query(sql, params as unknown[] | undefined)); },
    transaction(fn) {
      // PGlite is single-connection: transactions are serialised by the engine.
      return db.transaction(async (tx) => fn({ async query<R>(sql: string, params?: unknown[]) { return fix<R>(await tx.query(sql, params as unknown[] | undefined)); } })) as Promise<never>;
    },
    close: () => db.close(),
  };
}

export async function openDatabase(cfg: { databaseUrl: string; pgliteDir: string }): Promise<Database> {
  return cfg.databaseUrl ? createPostgres(cfg.databaseUrl) : createPglite(cfg.pgliteDir);
}
