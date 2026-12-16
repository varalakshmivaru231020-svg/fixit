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
import { cancelBooking, expireJobRequest, settleRefund, SYSTEM_ACTOR } from '../domain/bookings';
import { cancelOrder } from '../domain/shop';
import { ConcurrencyError, createStore } from '../store/store';

const BATCH = 50;

/**
 * unpaid-expiry (decision D-18): a prepaid booking or order whose payment has not been verified within
 * `unpaidHoldMinutes` is cancelled so its slot or stock is released. Its open gateway attempts are marked
 * FAILED. A payment that still arrives afterwards is refunded by verifyBookingPayment / verifyOrderPayment.
 */
export const unpaidExpiry: Job = {
  name: 'unpaid-expiry',
  everySeconds: 60,
  async run({ store, deps }: JobContext) {
    const cutoff = Date.now() - deps.cfg.unpaidHoldMinutes * 60_000;
    const reason = `Payment was not completed within ${deps.cfg.unpaidHoldMinutes} minutes`;
    const stale = (createdAt: string) => new Date(createdAt).getTime() < cutoff;
    const failAttempts = async (target: { bookingId: string } | { orderId: string }) => {
      for (const t of await store.transactions.find({ type: 'PAYMENT', status: 'PENDING', ...target })) t.status = 'FAILED';
    };

    const bookings = (await store.bookings.find({ status: 'PENDING' }, { sort: 'createdAt:asc', limit: BATCH }))
      .filter((b) => b.paymentMethod !== 'PAY_AFTER_SERVICE' && (b.paymentStatus === 'PENDING' || b.paymentStatus === 'FAILED') && stale(b.createdAt));
    for (const b of bookings) {
      await failAttempts({ bookingId: b.id });
      await cancelBooking(store, b, SYSTEM_ACTOR, reason, { refund: false, byCustomer: false });
    }

    const orders = (await store.orders.find({ status: 'PLACED' }, { sort: 'createdAt:asc', limit: BATCH }))
      .filter((o) => o.paymentMethod !== 'PAY_AFTER_SERVICE' && (o.paymentStatus === 'PENDING' || o.paymentStatus === 'FAILED') && stale(o.createdAt));
    for (const o of orders) {
      await failAttempts({ orderId: o.id });
      await cancelOrder(store, o, reason, false, 'System');
    }
  },
};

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

export const bookingJobs: Job[] = [jobRequestExpiry, refundSettlement, unpaidExpiry];
