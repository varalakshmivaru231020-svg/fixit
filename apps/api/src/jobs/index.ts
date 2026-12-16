/**
 * Background jobs: small periodic tasks that run in-process, each inside its own transaction
 * (technician response timeouts, unpaid-booking expiry, cleanup). Register jobs in `jobs` below.
 * With several API instances, move these to a single worker or guard them with an advisory lock.
 */
import type { Deps } from '../http/route';
import { ConcurrencyError, createStore, type AppStore } from '../store/store';
import { bookingJobs } from './booking-jobs';

export interface JobContext { store: AppStore; deps: Deps; afterCommit(fn: () => void | Promise<void>): void }
export interface Job { name: string; everySeconds: number; run(ctx: JobContext): Promise<void> }

const cleanup: Job = {
  name: 'cleanup',
  everySeconds: 3600,
  async run({ store }) {
    await store.sql(`DELETE FROM idempotency_keys WHERE created_at < now() - interval '48 hours'`);
    await store.sql(`DELETE FROM otp_requests WHERE created_at < now() - interval '24 hours'`);
    await store.sql(`DELETE FROM sessions WHERE expires_at < now() - interval '7 days'`);
    await store.sql(`DELETE FROM password_resets WHERE expires_at < now() - interval '1 day'`);
  },
};

/** Modules append their jobs here (see domain code for booking timeouts). */
export const jobs: Job[] = [cleanup, ...bookingJobs];

/** Run one job now. Exposed so tests can drive jobs deterministically. */
export async function runJob(deps: Deps, job: Job): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const hooks: (() => void | Promise<void>)[] = [];
    try {
      await deps.db.transaction(async (q) => {
        const store = createStore(q);
        await job.run({ store, deps, afterCommit: (fn) => { hooks.push(fn); } });
        await store.flush();
      });
      for (const h of hooks) { try { await h(); } catch (e) { deps.log.error(e, `job ${job.name}: afterCommit failed`); } }
      return;
    } catch (e) {
      if (e instanceof ConcurrencyError && attempt < 3) continue;
      throw e;
    }
  }
}

export function startJobs(deps: Deps): () => void {
  const timers = jobs.map((job) => {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try { await runJob(deps, job); } catch (e) { deps.log.error(e, `job ${job.name} failed`); } finally { running = false; }
    };
    const t = setInterval(tick, job.everySeconds * 1000);
    t.unref();
    return t;
  });
  return () => { for (const t of timers) clearInterval(t); };
}
