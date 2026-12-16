/**
 * Provider adapters (Razorpay, MSG91) against a fake fetch, production configuration rules for them, and the
 * Razorpay webhook route driven through the test server (mock gateway signs webhooks the same way).
 */
import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { ApiFailure } from '../src/http/errors';
import { DisabledGateway, Msg91Sms, RazorpayGateway, type FetchLike } from '../src/services';
import { addDays, dateKey } from '../src/http/util';
import { SEED, startTestServer, type TestServer } from './helpers';

interface Recorded { url: string; method: string; headers: Record<string, string>; body: unknown }
/** A fetch that records every call and answers from a queue of responses. */
function fakeFetch(responses: { status: number; body: unknown }[]) {
  const calls: Recorded[] = [];
  const f: FetchLike = async (input, init) => {
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    calls.push({ url: String(input), method: init?.method ?? 'GET', headers, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const next = responses.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetch: f, calls };
}

describe('RazorpayGateway', () => {
  const opts = { keyId: 'rzp_test_key', keySecret: 'rzp_test_secret', webhookSecret: 'whsec_test' };

  it('creates orders with basic auth and INR amounts in paise', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, body: { id: 'order_123', amount: 49900, status: 'created' } }]);
    const gw = new RazorpayGateway({ ...opts, fetch });
    const order = await gw.createOrder({ amount: 49900, receipt: 'FX-2001' });
    expect(order).toEqual({ gatewayOrderId: 'order_123', amount: 49900, key: 'rzp_test_key' });
    expect(calls[0]).toMatchObject({ url: 'https://api.razorpay.com/v1/orders', method: 'POST', body: { amount: 49900, currency: 'INR', receipt: 'FX-2001' } });
    expect(calls[0]!.headers.authorization).toBe(`Basic ${Buffer.from('rzp_test_key:rzp_test_secret').toString('base64')}`);
  });

  it('turns a gateway failure into a 502 the client can show', async () => {
    const { fetch } = fakeFetch([{ status: 401, body: { error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } } }]);
    const gw = new RazorpayGateway({ ...opts, fetch });
    const err = await gw.createOrder({ amount: 100, receipt: 'x' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect((err as ApiFailure).status).toBe(502);
    expect((err as ApiFailure).details).toEqual({ gateway: ['Authentication failed'] });
  });

  it('verifies the checkout signature over order_id|payment_id with the key secret', () => {
    const gw = new RazorpayGateway(opts);
    const good = createHmac('sha256', opts.keySecret).update('order_1|pay_1').digest('hex');
    expect(gw.verify({ gatewayOrderId: 'order_1', gatewayPaymentId: 'pay_1', signature: good })).toBe(true);
    expect(gw.verify({ gatewayOrderId: 'order_1', gatewayPaymentId: 'pay_2', signature: good })).toBe(false);
    expect(gw.verify({ gatewayOrderId: 'order_1', gatewayPaymentId: 'pay_1', signature: '' })).toBe(false);
  });

  it('verifies webhooks over the raw body with the webhook secret, never the key secret', () => {
    const gw = new RazorpayGateway(opts);
    const raw = '{"event":"payment.captured"}';
    expect(gw.verifyWebhook(raw, createHmac('sha256', 'whsec_test').update(raw).digest('hex'))).toBe(true);
    expect(gw.verifyWebhook(raw, createHmac('sha256', opts.keySecret).update(raw).digest('hex'))).toBe(false);
    expect(new RazorpayGateway({ keyId: 'k', keySecret: 's' }).verifyWebhook(raw, createHmac('sha256', 'whsec_test').update(raw).digest('hex'))).toBe(false);
  });

  it('refunds with an idempotency key and our transaction id as the receipt', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, body: { id: 'rfnd_1', status: 'processed' } }]);
    const gw = new RazorpayGateway({ ...opts, fetch });
    expect(await gw.refund({ gatewayPaymentId: 'pay_1', amount: 25000, reference: 'txn_abc123def456' })).toEqual({ refundId: 'rfnd_1' });
    expect(calls[0]).toMatchObject({ url: 'https://api.razorpay.com/v1/payments/pay_1/refund', method: 'POST', body: { amount: 25000, speed: 'normal', receipt: 'txn_abc123def456' } });
    expect(calls[0]!.headers['x-refund-idempotency']).toMatch(/^[A-Za-z0-9_-]{10,}$/);
  });

  it('returns the existing refund when Razorpay reports the receipt as already used', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 400, body: { error: { code: 'BAD_REQUEST_ERROR', description: 'Duplicate receipt found for this refund request.' } } },
      { status: 200, body: { entity: 'collection', count: 2, items: [{ id: 'rfnd_other', receipt: 'txn_other' }, { id: 'rfnd_existing', receipt: 'txn_abc123def456' }] } },
    ]);
    const gw = new RazorpayGateway({ ...opts, fetch });
    expect(await gw.refund({ gatewayPaymentId: 'pay_1', amount: 25000, reference: 'txn_abc123def456' })).toEqual({ refundId: 'rfnd_existing' });
    expect(calls[1]).toMatchObject({ url: 'https://api.razorpay.com/v1/payments/pay_1/refunds?count=100', method: 'GET' });
  });

  it('fails loudly when the refund cannot be created or found', async () => {
    const { fetch } = fakeFetch([{ status: 400, body: { error: { description: 'Insufficient balance' } } }, { status: 200, body: { items: [] } }]);
    const gw = new RazorpayGateway({ ...opts, fetch });
    await expect(gw.refund({ gatewayPaymentId: 'pay_1', amount: 1, reference: 'txn_abc123def456' })).rejects.toThrow(/Insufficient balance/);
  });

  it('refuses to start without credentials', () => {
    expect(() => new RazorpayGateway({ keyId: '', keySecret: 'x' })).toThrow(/RAZORPAY_KEY_ID/);
  });
});

describe('Msg91Sms', () => {
  it('sends our OTP into the DLT template with the auth key header', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, body: { type: 'success', message: 'request id' } }]);
    const sms = new Msg91Sms({ authKey: 'AUTHKEY', templateId: 'TPL123', fetch });
    await sms.sendOtp('9876543210', '482913', 5);
    const u = new URL(calls[0]!.url);
    expect(u.origin + u.pathname).toBe('https://control.msg91.com/api/v5/otp');
    expect(Object.fromEntries(u.searchParams)).toEqual({ template_id: 'TPL123', mobile: '919876543210', otp_expiry: '5' });
    expect(calls[0]).toMatchObject({ method: 'POST', body: { OTP: '482913' } });
    expect(calls[0]!.headers.authkey).toBe('AUTHKEY');
  });

  it('treats a 200 with type=error as a failure', async () => {
    const { fetch } = fakeFetch([{ status: 200, body: { type: 'error', message: 'Template not found' } }]);
    await expect(new Msg91Sms({ authKey: 'k', templateId: 't', fetch }).sendOtp('9876543210', '1', 5)).rejects.toThrow(/Template not found/);
  });
});

describe('DisabledGateway', () => {
  it('refuses online payment with 503', async () => {
    const err = await new DisabledGateway().createOrder().catch((e: unknown) => e);
    expect((err as ApiFailure).status).toBe(503);
    expect((err as ApiFailure).code).toBe('PAYMENTS_UNAVAILABLE');
  });
});

describe('production configuration for providers', () => {
  const saved = { ...process.env };
  afterEach(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });
  const base = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', JWT_SECRET: 'a'.repeat(40), OTP_MODE: 'sms', SEED_ON_EMPTY: 'false' };

  it('refuses the mock gateway and the console SMS provider', () => {
    Object.assign(process.env, base, { PAYMENT_GATEWAY: 'mock', SMS_PROVIDER: 'console' });
    expect(() => loadConfig()).toThrow(/PAYMENT_GATEWAY must be razorpay or disabled[\s\S]*SMS_PROVIDER=msg91/);
  });

  it('needs the provider credentials when a provider is chosen', () => {
    Object.assign(process.env, base, { PAYMENT_GATEWAY: 'razorpay', SMS_PROVIDER: 'msg91' });
    delete process.env.RAZORPAY_KEY_ID; delete process.env.MSG91_AUTH_KEY;
    expect(() => loadConfig()).toThrow(/RAZORPAY_KEY_ID[\s\S]*MSG91_AUTH_KEY/);
  });

  it('accepts a complete provider configuration', () => {
    Object.assign(process.env, base, { PAYMENT_GATEWAY: 'razorpay', RAZORPAY_KEY_ID: 'k', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'w', SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'a', MSG91_OTP_TEMPLATE_ID: 't' });
    expect(loadConfig()).toMatchObject({ paymentGateway: 'razorpay', smsProvider: 'msg91' });
  });
});

describe('POST /webhooks/razorpay', () => {
  let s: TestServer;
  beforeAll(async () => { s = await startTestServer(); });
  afterAll(async () => { await s.close(); });

  const send = (body: unknown, signature?: string) => {
    const raw = JSON.stringify(body);
    return s.raw('POST', '/webhooks/razorpay', { body, headers: { 'x-razorpay-signature': signature ?? s.gateway.signWebhook(raw) } });
  };
  const captured = (orderId: string, paymentId: string, amount: number) => ({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, status: 'captured' } } } });

  it('rejects a bad signature', async () => {
    const res = await send({ event: 'payment.captured' }, 'nope');
    expect(res.status).toBe(401);
  });

  it('completes a booking payment the client never verified, once', async () => {
    const { api } = await s.customer();
    const address = (await api.customer.addresses())[0]!;
    await api.cart.addItem('svc_split_ac_service');
    const slots = await s.anon.catalogue.slots(['svc_split_ac_service'], dateKey(addDays(new Date(), 2)));
    const { booking, payment } = await api.bookings.create({ addressId: address.id, slotId: slots.find((x) => x.available)!.id, paymentMethod: 'UPI' });
    expect(booking).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING' });

    const wrongAmount = await send(captured(payment!.gatewayOrderId, 'pay_hook_1', booking.breakdown.total + 1));
    expect(await wrongAmount.json()).toMatchObject({ received: true, applied: false, reason: /amount/ });

    const first = await send(captured(payment!.gatewayOrderId, 'pay_hook_1', booking.breakdown.total));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ received: true, applied: true });
    const paid = await api.bookings.get(booking.id);
    expect(paid.paymentStatus).toBe('PAID');
    // Confirmed, then auto-assigned when the seeded settings have autoAssign on.
    expect(['CONFIRMED', 'TECHNICIAN_ASSIGNED']).toContain(paid.status);
    expect(paid.timeline.some((e) => e.status === 'CONFIRMED')).toBe(true);
    const txns = (await api.customer.transactions({ pageSize: 50 })).items.filter((t) => t.bookingId === booking.id);
    expect(txns.find((t) => t.type === 'PAYMENT')).toMatchObject({ status: 'SUCCESS', reference: 'pay_hook_1', gatewayRef: 'pay_hook_1' });

    const again = await send(captured(payment!.gatewayOrderId, 'pay_hook_1', booking.breakdown.total));
    expect(await again.json()).toMatchObject({ applied: false });
    expect((await api.bookings.get(booking.id)).timeline.filter((e) => e.status === 'PAYMENT')).toHaveLength(1);

    // Razorpay reports the refund as processed: our refund transaction id travels in `receipt`.
    const admin = await s.admin('operations_manager');
    await admin.admin.bookings.cancel(booking.id, 'Customer request', true);
    const refund = (await api.customer.transactions({ pageSize: 50 })).items.find((t) => t.bookingId === booking.id && t.type === 'REFUND')!;
    expect(refund.status).toBe('PENDING');
    const processed = await send({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_hook_1', payment_id: 'pay_hook_1', receipt: refund.id, status: 'processed' } } } });
    expect(await processed.json()).toMatchObject({ applied: true });
    expect(await api.bookings.get(booking.id)).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    expect(await (await send({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_hook_1', receipt: refund.id } } } })).json()).toMatchObject({ applied: false, reason: 'already settled' });
  });

  it('acknowledges events it does not handle', async () => {
    const res = await send({ event: 'payment.failed', payload: {} });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ received: true, applied: false });
  });

  it('still honours the demo OTP flow with the console SMS provider', async () => {
    const { requestId } = await s.anon.auth.requestOtp('9000000999', 'CUSTOMER');
    expect((await s.anon.auth.verifyOtp(requestId, SEED.otp)).session.accessToken).toBeTruthy();
  });
});
