/**
 * Provider webhooks. Not part of the client contract (endpoints.ts); the providers call these.
 *
 * Razorpay: POST /api/v1/webhooks/razorpay, signed with HMAC-SHA256(raw body, webhook secret) in
 * `X-Razorpay-Signature`. Webhooks are the source of truth for payment state: a customer who closes the
 * browser after paying never calls /me/payments/verify, so `payment.captured` completes the booking or order
 * here. Events are applied once (a second delivery finds nothing pending) and unknown events are acknowledged.
 */
import { confirmBooking, onBookingPaid, settleRefund, SYSTEM_ACTOR } from '../domain/bookings';
import { markCaptured, pendingAttempt } from '../domain/payments';
import { onOrderPaid } from '../domain/shop';
import { fail } from '../http/errors';
import { route, type RouteDef } from '../http/route';

interface RazorpayEvent {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } };
    refund?: { entity?: { id?: string; payment_id?: string; receipt?: string | null; status?: string } };
  };
}

export interface WebhookAck { received: true; applied: boolean; reason?: string }

export const webhookRoutes: RouteDef[] = [
  route('post', '/webhooks/razorpay', async (ctx): Promise<WebhookAck> => {
    const raw = ctx.rawBody();
    if (!raw || !ctx.services.gateway.verifyWebhook(raw, ctx.header('x-razorpay-signature') ?? '')) fail(401, 'INVALID_SIGNATURE', 'Webhook signature does not match');
    const ev = await ctx.body<RazorpayEvent>();

    if (ev.event === 'payment.captured' || ev.event === 'order.paid') {
      const p = ev.payload?.payment?.entity;
      if (!p?.id || !p.order_id) return { received: true, applied: false, reason: 'no payment in payload' };
      const attempt = await pendingAttempt(ctx.store, p.order_id);
      // Already verified by the client, applied by an earlier delivery, or an order this system never created.
      if (!attempt) return { received: true, applied: false, reason: 'no pending attempt for this order' };
      if (typeof p.amount === 'number' && p.amount !== attempt.amount) return { received: true, applied: false, reason: 'amount differs from the checkout attempt' };
      await markCaptured(ctx.store, attempt, p.id);
      if (attempt.bookingId) {
        const b = await ctx.store.bookings.get(attempt.bookingId);
        if (b) { await onBookingPaid(ctx.store, b, attempt); await confirmBooking(ctx.store, b, SYSTEM_ACTOR); }
      } else if (attempt.orderId) {
        const o = await ctx.store.orders.get(attempt.orderId);
        if (o) await onOrderPaid(ctx.store, o, attempt);
      }
      return { received: true, applied: true };
    }

    if (ev.event === 'refund.processed') {
      const r = ev.payload?.refund?.entity;
      // `receipt` carries our refund transaction id (see RazorpayGateway.refund).
      const txn = r?.receipt ? await ctx.store.transactions.get(r.receipt) : undefined;
      if (!txn || txn.type !== 'REFUND') return { received: true, applied: false, reason: 'unknown refund' };
      if (txn.status !== 'PENDING') return { received: true, applied: false, reason: 'already settled' };
      await settleRefund(ctx.store, txn, r?.id ?? null);
      return { received: true, applied: true };
    }

    return { received: true, applied: false, reason: `event ${ev.event ?? 'unknown'} not handled` };
  }, { rateLimit: 240 }),
];
