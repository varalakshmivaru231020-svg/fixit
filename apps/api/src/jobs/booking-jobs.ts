/**
 * Timed booking rules, replacing the in-browser timers of the frontend mock.
 *
 *  - job-request-expiry: a technician who has not answered a job request by `expiresAt` is unassigned
 *    (docs/02-user-flows.md, flow 5 step 7: "Timeout -> server unassigns").
 *  - refund-settlement: completes PENDING refunds (the mock settled them with a 4-second timer). Refunds of a
 *    gateway payment are sent to the payment gateway first and only settle when the gateway accepts them.
 *
 * Only types are imported from './index': index imports this file to register the jobs.
 */
import type { Job, JobContext } from './index';
import { expireJobRequest, settleRefund } from '../domain/bookings';
import { ConcurrencyError, createStore } from '../store/store';

const BATCH = 50;

export const jobRequestExpiry: Job = {
  name: 'job-request-expiry',
  everySeconds: 15,
  async run({ store }: JobContext) {
    const due = await store.jobRequests.find({ status: 'OPEN', expiresAt: { lte: new Date() } }, { sort: 'expiresAt:asc', limit: BATCH });
    for (const request of due) await expireJobRequest(store, request);
  },
};

export const refundSettlement: Job = {
  name: 'refund-settlement',
  everySeconds: 10,
  async run({ store, deps, afterCommit }: JobContext) {
    const pending = await store.transactions.find({ type: 'REFUND', status: 'PENDING' }, { sort: 'createdAt:asc', limit: BATCH });
    for (const txn of pending) {
      // Manual refunds and refunds of payments that never went through the gateway: nothing to call.
      if (!txn.gatewayRef) { await settleRefund(store, txn, null); continue; }
      const { id, amount, gatewayRef: gatewayPaymentId } = txn;
      // The gateway call is not idempotent, so it runs after this transaction has committed and its result is
      // saved in a transaction of its own. A failed call leaves the refund PENDING for the next run.
      afterCommit(async () => {
        const { refundId } = await deps.services.gateway.refund({ gatewayPaymentId, amount, reference: id });
        for (let attempt = 1; ; attempt++) {
          try {
            await deps.db.transaction(async (q) => {
              const s = createStore(q);
              const fresh = await s.transactions.get(id);
              if (fresh) await settleRefund(s, fresh, refundId);
              await s.flush();
            });
            return;
          } catch (e) {
            if (e instanceof ConcurrencyError && attempt < 3) continue;
            throw e;
          }
        }
      });
    }
  },
};

export const bookingJobs: Job[] = [jobRequestExpiry, refundSettlement];
