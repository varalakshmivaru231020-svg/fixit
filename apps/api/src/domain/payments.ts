/**
 * Online payments through the PaymentGateway port, shared by bookings and shop orders.
 *
 * The frontend mock handed out a made-up gateway order and accepted any `gatewayPaymentId`. Here:
 *  1. openGatewayPayment() asks the gateway for an order and records a PENDING PAYMENT transaction whose
 *     `gatewayRef` is the gateway order id. That row is what ties a gateway order to one booking/order and amount.
 *  2. claimGatewayPayment() accepts a payment only when the gateway order belongs to the same booking/order,
 *     is still PENDING, the amount is unchanged and `gateway.verify()` accepts the signature. The row then
 *     becomes SUCCESS and its `reference`/`gatewayRef` become the gateway payment id (used later for refunds).
 */
import type { PaymentMethod, Transaction } from '@fixit/api-client';
import { fail } from '../http/errors';
import { uid } from '../http/util';
import type { GatewayOrder, PaymentGateway } from '../services';
import type { AppStore } from '../store/store';

/** What the client sends back after the gateway checkout (body of POST /me/payments/verify). */
export interface PaymentProof { gatewayOrderId?: string; gatewayPaymentId?: string; signature?: string }

export interface PaymentTarget {
  bookingId?: string;
  orderId?: string;
  customer: { id: string; name: string };
  amount: number;
  method: PaymentMethod;
  /** Human reference sent to the gateway as the receipt (FX-… / FO-…). */
  receipt: string;
}

function verificationFailed(details: Record<string, string[]>): never { return fail(422, 'PAYMENT_VERIFICATION_FAILED', 'Payment could not be verified', details); }

/** Creates a gateway order and the PENDING transaction that binds it to the booking/order. */
export async function openGatewayPayment(store: AppStore, gateway: PaymentGateway, target: PaymentTarget): Promise<GatewayOrder> {
  const order = await gateway.createOrder({ amount: target.amount, receipt: target.receipt });
  const txn: Transaction = {
    id: uid('txn'), reference: order.gatewayOrderId, customer: { id: target.customer.id, name: target.customer.name }, amount: target.amount,
    method: target.method, status: 'PENDING', gatewayRef: order.gatewayOrderId, createdAt: new Date().toISOString(), type: 'PAYMENT',
  };
  if (target.bookingId) txn.bookingId = target.bookingId;
  if (target.orderId) txn.orderId = target.orderId;
  store.transactions.add(txn);
  return order;
}

/**
 * Verifies a gateway payment and marks its transaction SUCCESS. Throws 422 PAYMENT_VERIFICATION_FAILED
 * when anything does not line up; nothing is changed in that case.
 */
export async function claimGatewayPayment(store: AppStore, gateway: PaymentGateway, target: { bookingId: string } | { orderId: string }, expectedAmount: number, proof: PaymentProof): Promise<Transaction> {
  if (!proof.gatewayPaymentId) verificationFailed({ gatewayPaymentId: ['Required'] });
  if (!proof.gatewayOrderId) verificationFailed({ gatewayOrderId: ['Required'] });
  if (!proof.signature) verificationFailed({ signature: ['Required'] });
  const { gatewayOrderId, gatewayPaymentId, signature } = proof as Required<PaymentProof>;
  const attempt = await store.transactions.findOne({ gatewayRef: gatewayOrderId, type: 'PAYMENT', status: 'PENDING', ...target });
  if (!attempt) verificationFailed({ gatewayOrderId: ['Unknown or already used payment order'] });
  if (!gateway.verify({ gatewayOrderId, gatewayPaymentId, signature })) verificationFailed({ signature: ['Invalid signature'] });
  if (attempt.amount !== expectedAmount) fail(422, 'PAYMENT_VERIFICATION_FAILED', 'The amount payable changed after this payment was started. Please contact support.', { amount: ['Amount mismatch'] });
  await markCaptured(store, attempt, gatewayPaymentId);
  return attempt;
}

/** The open checkout attempt for a gateway order id, if any (used by webhooks, which carry no per-payment signature). */
export function pendingAttempt(store: AppStore, gatewayOrderId: string): Promise<Transaction | undefined> {
  return store.transactions.findOne({ gatewayRef: gatewayOrderId, type: 'PAYMENT', status: 'PENDING' });
}

/** Marks a checkout attempt as captured by the gateway and abandons the other open attempts of the same booking/order. */
export async function markCaptured(store: AppStore, attempt: Transaction, gatewayPaymentId: string): Promise<Transaction> {
  attempt.status = 'SUCCESS';
  attempt.reference = gatewayPaymentId;
  attempt.gatewayRef = gatewayPaymentId;
  const target = attempt.bookingId ? { bookingId: attempt.bookingId } : attempt.orderId ? { orderId: attempt.orderId } : null;
  if (target) for (const other of await store.transactions.find({ type: 'PAYMENT', status: 'PENDING', ...target })) if (other.id !== attempt.id) other.status = 'FAILED';
  return attempt;
}

/** The captured payment of a booking/order (newest first), if any. */
export function capturedPayment(store: AppStore, target: { bookingId: string } | { orderId: string }): Promise<Transaction | undefined> {
  return store.transactions.findOne({ type: 'PAYMENT', status: 'SUCCESS', ...target });
}
