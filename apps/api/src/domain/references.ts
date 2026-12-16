/** Human-readable, unique references (FX-2151, FO-5041) backed by the atomic counters table. */
import type { AppStore } from '../store/store';

/**
 * Next reference for `table`. The counter is created on first use, starting after the highest existing
 * `<prefix><number>` reference (or at `floor` when there is none), so it never collides with seeded or imported rows.
 */
export async function nextReference(store: AppStore, counter: string, table: 'bookings' | 'orders', prefix: string, floor: number): Promise<string> {
  let start = floor;
  const existing = await store.sql<{ value: number | string }>('SELECT value FROM counters WHERE name = $1', [counter]);
  if (!existing.length) {
    const rows = await store.sql<{ max: number | string | null }>(
      `SELECT MAX(CAST(substring(reference FROM ${prefix.length + 1}) AS bigint)) AS max FROM ${table} WHERE reference ~ $1`, [`^${prefix}[0-9]+$`],
    );
    const max = Number(rows[0]?.max ?? 0);
    if (max >= start) start = max + 1;
  }
  return `${prefix}${await store.nextCounter(counter, start)}`;
}
