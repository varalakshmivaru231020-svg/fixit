/**
 * Schema management.
 *
 * 1. Declarative sync for collection tables: CREATE TABLE / ADD COLUMN / CREATE INDEX IF NOT EXISTS,
 *    derived from store/collections.ts. Additive only; it never drops or retypes a column.
 * 2. Numbered migrations (below) for anything the sync cannot express. Each runs once, in order,
 *    inside a transaction, and is recorded in schema_migrations.
 */
import type { Database, Queryable } from './driver';
import { collections, type ColType, type CollectionDef } from '../store/collections';

const SQL_TYPE: Record<ColType, string> = { text: 'text', int: 'integer', bigint: 'bigint', float: 'double precision', bool: 'boolean', timestamptz: 'timestamptz', 'text[]': 'text[]' };

const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: '001_core',
    sql: `
      CREATE TABLE IF NOT EXISTS kv (key text PRIMARY KEY, doc jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS counters (name text PRIMARY KEY, value bigint NOT NULL);
      CREATE TABLE IF NOT EXISTS idempotency_keys (
        key text NOT NULL, scope text NOT NULL, status integer NOT NULL, body jsonb,
        created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (key, scope)
      );
      CREATE INDEX IF NOT EXISTS idempotency_keys_created_at ON idempotency_keys (created_at);
    `,
  },
];

async function syncCollection(q: Queryable, def: CollectionDef<unknown>) {
  const t = def.table;
  await q.query(`CREATE TABLE IF NOT EXISTS ${t} (
    id text PRIMARY KEY,
    owner_id text,
    seq bigserial NOT NULL,
    version integer NOT NULL DEFAULT 1,
    doc jsonb NOT NULL,
    search text,
    row_created_at timestamptz NOT NULL DEFAULT now(),
    row_updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q.query(`CREATE INDEX IF NOT EXISTS ${t}_owner_seq ON ${t} (owner_id, seq)`);
  await q.query(`CREATE INDEX IF NOT EXISTS ${t}_seq ON ${t} (seq)`);
  for (const [name, col] of Object.entries(def.columns)) {
    await q.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${name} ${SQL_TYPE[col.type]}`);
    if (col.unique) await q.query(`CREATE UNIQUE INDEX IF NOT EXISTS ${t}_${name}_key ON ${t} (${name})`);
    else if (col.index) await q.query(`CREATE INDEX IF NOT EXISTS ${t}_${name}_idx ON ${t} (${name})`);
  }
}

export async function migrate(db: Database): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await db.query<{ id: string }>('SELECT id FROM schema_migrations')).rows.map((r) => r.id));
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await db.transaction(async (q) => {
      for (const stmt of m.sql.split(';').map((s) => s.trim()).filter(Boolean)) await q.query(stmt);
      await q.query('INSERT INTO schema_migrations (id) VALUES ($1)', [m.id]);
    });
  }
  await db.transaction(async (q) => {
    for (const def of Object.values(collections)) await syncCollection(q, def as CollectionDef<unknown>);
  });
}
