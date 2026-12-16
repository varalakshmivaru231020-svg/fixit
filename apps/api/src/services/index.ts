/**
 * External service ports. Each has a safe development implementation and, where the provider has been chosen
 * (docs/07-decisions-log.md: D-02 Razorpay, D-04 MSG91), a real adapter selected by configuration.
 * Route code only ever sees the port.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Config } from '../config';
import { fail } from '../http/errors';

/** Injectable fetch so adapters can be tested without the network. */
export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

const sameHex = (a: string, b: string) => { const x = Buffer.from(a); const y = Buffer.from(String(b ?? '')); return x.length === y.length && timingSafeEqual(x, y); };

/* ---------------- SMS ---------------- */
/** Indian DLT rules allow only registered templates, so the port sends an OTP into a template rather than free text. */
export interface SmsProvider { sendOtp(phone: string, code: string, expiresMinutes: number): Promise<void> }

export class ConsoleSms implements SmsProvider {
  sent: { phone: string; code: string }[] = [];
  constructor(private log: (msg: string) => void) {}
  async sendOtp(phone: string, code: string) { this.sent.push({ phone, code }); this.log(`[sms] OTP to ${phone.slice(0, 2)}******${phone.slice(-2)} (not sent: console provider)`); }
}

export interface Msg91Options { authKey: string; templateId: string; fetch?: FetchLike; baseUrl?: string }
/**
 * MSG91 OTP API v5: POST /api/v5/otp?template_id=&mobile=&otp_expiry= with the `authkey` header and our own
 * code in the JSON body as `OTP`, so the server keeps control of the code it later verifies. MSG91 can answer
 * 200 for failures, so the body's `type` is checked too.
 */
export class Msg91Sms implements SmsProvider {
  private fetch: FetchLike;
  private base: string;
  constructor(private opts: Msg91Options) { this.fetch = opts.fetch ?? fetch; this.base = (opts.baseUrl ?? 'https://control.msg91.com').replace(/\/$/, ''); }
  async sendOtp(phone: string, code: string, expiresMinutes: number) {
    const url = new URL(`${this.base}/api/v5/otp`);
    url.searchParams.set('template_id', this.opts.templateId);
    url.searchParams.set('mobile', `91${phone}`);
    url.searchParams.set('otp_expiry', String(Math.max(1, Math.round(expiresMinutes))));
    const res = await this.fetch(url, { method: 'POST', headers: { authkey: this.opts.authKey, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ OTP: code }) });
    const body = (await res.json().catch(() => null)) as { type?: string; message?: string } | null;
    if (!res.ok || body?.type !== 'success') throw new Error(`MSG91 rejected the OTP SMS (${res.status}): ${body?.message ?? 'no details'}`);
  }
}

/* ---------------- Email ---------------- */
export interface Mailer { send(to: string, subject: string, body: string): Promise<void> }
export class ConsoleMailer implements Mailer {
  sent: { to: string; subject: string; body: string }[] = [];
  constructor(private log: (msg: string) => void) {}
  async send(to: string, subject: string, body: string) { this.sent.push({ to, subject, body }); this.log(`[mail] "${subject}" queued`); }
}

/* ---------------- Push ---------------- */
export interface PushProvider { send(tokens: string[], n: { title: string; body: string; link?: string }): Promise<void> }
export class NoopPush implements PushProvider { async send() { /* no provider configured */ } }

/* ---------------- Payment gateway ---------------- */
export interface GatewayOrder { gatewayOrderId: string; amount: number; key: string }
export interface PaymentGateway {
  name: string;
  /** Public key id handed to the client checkout. */
  publicKey: string;
  createOrder(input: { amount: number; receipt: string }): Promise<GatewayOrder>;
  /** True when the signature proves the gateway confirmed this payment for this order. */
  verify(input: { gatewayOrderId: string; gatewayPaymentId: string; signature: string }): boolean;
  /** True when `signature` is the provider's signature over the raw webhook body. */
  verifyWebhook(rawBody: string, signature: string): boolean;
  /** `reference` is our refund transaction id; providers must use it as the idempotency key so a retry never refunds twice. */
  refund(input: { gatewayPaymentId: string; amount: number; reference: string }): Promise<{ refundId: string }>;
}

/**
 * Test gateway. Orders are local ids; a payment is valid when its signature is
 * HMAC-SHA256(`${orderId}|${paymentId}`, secret), the same scheme Razorpay uses, so swapping in a
 * real provider changes createOrder/refund only. `sign()` lets tests and demo clients produce a valid signature.
 */
export class MockGateway implements PaymentGateway {
  name = 'mock';
  publicKey = 'mock_key';
  constructor(private secret: string) {}
  async createOrder(input: { amount: number; receipt: string }): Promise<GatewayOrder> {
    return { gatewayOrderId: `order_${randomBytes(8).toString('hex')}`, amount: input.amount, key: this.publicKey };
  }
  sign(gatewayOrderId: string, gatewayPaymentId: string) { return createHmac('sha256', this.secret).update(`${gatewayOrderId}|${gatewayPaymentId}`).digest('hex'); }
  verify(input: { gatewayOrderId: string; gatewayPaymentId: string; signature: string }) { return sameHex(this.sign(input.gatewayOrderId, input.gatewayPaymentId), input.signature); }
  signWebhook(rawBody: string) { return createHmac('sha256', this.secret).update(rawBody).digest('hex'); }
  verifyWebhook(rawBody: string, signature: string) { return sameHex(this.signWebhook(rawBody), signature); }
  private refunds = new Map<string, string>();
  async refund(input: { gatewayPaymentId: string; amount: number; reference: string }) {
    let refundId = this.refunds.get(input.reference);
    if (!refundId) { refundId = `rfnd_${randomBytes(8).toString('hex')}`; this.refunds.set(input.reference, refundId); }
    return { refundId };
  }
}

/** Production without a gateway: online methods are refused with 503 and the apps fall back to pay after service. */
export class DisabledGateway implements PaymentGateway {
  name = 'disabled';
  publicKey = '';
  async createOrder(): Promise<GatewayOrder> { return fail(503, 'PAYMENTS_UNAVAILABLE', 'Online payment is not available right now. Please choose pay after service.'); }
  verify() { return false; }
  verifyWebhook() { return false; }
  async refund(): Promise<{ refundId: string }> { throw new Error('No payment gateway is configured; refund this payment manually'); }
}

export interface RazorpayOptions { keyId: string; keySecret: string; webhookSecret?: string; fetch?: FetchLike; baseUrl?: string }
interface RazorpayError { error?: { code?: string; description?: string } }

/**
 * Razorpay (decision D-02). Orders API for checkout, HMAC-SHA256(`order_id|payment_id`, key secret) for the
 * client-side proof, HMAC-SHA256(raw body, webhook secret) for webhooks, and Refunds API with the
 * `X-Refund-Idempotency` header and `receipt` set to our refund transaction id, so a retried refund is never
 * paid twice: when Razorpay reports the receipt as already used, the existing refund is looked up and returned.
 */
export class RazorpayGateway implements PaymentGateway {
  name = 'razorpay';
  publicKey: string;
  private fetch: FetchLike;
  private base: string;
  constructor(private opts: RazorpayOptions) {
    if (!opts.keyId || !opts.keySecret) throw new Error('Razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET');
    this.publicKey = opts.keyId;
    this.fetch = opts.fetch ?? fetch;
    this.base = (opts.baseUrl ?? 'https://api.razorpay.com').replace(/\/$/, '');
  }

  private async call<T>(method: 'GET' | 'POST', apiPath: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T & RazorpayError }> {
    const auth = Buffer.from(`${this.opts.keyId}:${this.opts.keySecret}`).toString('base64');
    const res = await this.fetch(`${this.base}${apiPath}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const parsed = (await res.json().catch(() => ({}))) as T & RazorpayError;
    return { status: res.status, body: parsed };
  }

  async createOrder(input: { amount: number; receipt: string }): Promise<GatewayOrder> {
    const { status, body } = await this.call<{ id?: string; amount?: number }>('POST', '/v1/orders', { amount: input.amount, currency: 'INR', receipt: input.receipt.slice(0, 40) });
    if (status < 200 || status >= 300 || !body.id) return fail(502, 'GATEWAY_ERROR', 'The payment gateway could not start this payment. Please try again.', { gateway: [body.error?.description ?? `HTTP ${status}`] });
    return { gatewayOrderId: body.id, amount: input.amount, key: this.publicKey };
  }

  verify(input: { gatewayOrderId: string; gatewayPaymentId: string; signature: string }) {
    const expected = createHmac('sha256', this.opts.keySecret).update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`).digest('hex');
    return sameHex(expected, input.signature);
  }

  verifyWebhook(rawBody: string, signature: string) {
    if (!this.opts.webhookSecret) return false;
    return sameHex(createHmac('sha256', this.opts.webhookSecret).update(rawBody).digest('hex'), signature);
  }

  async refund(input: { gatewayPaymentId: string; amount: number; reference: string }): Promise<{ refundId: string }> {
    const key = input.reference.replace(/[^A-Za-z0-9_-]/g, '_').padEnd(10, '_');
    const created = await this.call<{ id?: string }>('POST', `/v1/payments/${encodeURIComponent(input.gatewayPaymentId)}/refund`, { amount: input.amount, speed: 'normal', receipt: input.reference }, { 'X-Refund-Idempotency': key });
    if (created.status >= 200 && created.status < 300 && created.body.id) return { refundId: created.body.id };
    // 400 "Duplicate receipt" or 409 (same idempotency key in progress/processed): the refund exists already.
    if (created.status === 400 || created.status === 409) {
      const list = await this.call<{ items?: { id: string; receipt?: string | null }[] }>('GET', `/v1/payments/${encodeURIComponent(input.gatewayPaymentId)}/refunds?count=100`);
      const existing = list.body.items?.find((r) => r.receipt === input.reference);
      if (existing) return { refundId: existing.id };
    }
    throw new Error(`Razorpay refund failed (${created.status}): ${created.body.error?.description ?? 'no details'}`);
  }
}

/* ---------------- File storage ---------------- */
export interface FileStorage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  /** Time-limited URL for a private file. */
  signedUrl(key: string, ttlSeconds?: number): string;
  verifySignature(key: string, expires: string, sig: string): boolean;
}

/** Local-disk storage with HMAC-signed, expiring URLs served by GET /api/v1/files/*. Swap for S3/GCS in production. */
export class LocalStorage implements FileStorage {
  constructor(private dir: string, private publicUrl: string, private secret: string) {}
  private file(key: string) {
    const safe = key.replace(/\.\.+/g, '.').replace(/[^A-Za-z0-9._/-]/g, '_');
    return path.join(this.dir, safe);
  }
  async put(key: string, data: Buffer) { const f = this.file(key); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, data); }
  async get(key: string) { try { return await readFile(this.file(key)); } catch { return null; } }
  private sig(key: string, expires: string) { return createHmac('sha256', this.secret).update(`${key}|${expires}`).digest('hex'); }
  signedUrl(key: string, ttlSeconds = 3600) {
    const expires = String(Math.floor(Date.now() / 1000) + ttlSeconds);
    return `${this.publicUrl}/api/v1/files/${key}?expires=${expires}&sig=${this.sig(key, expires)}`;
  }
  verifySignature(key: string, expires: string, sig: string) {
    if (!/^\d+$/.test(expires) || Number(expires) < Date.now() / 1000) return false;
    return sameHex(this.sig(key, expires), sig);
  }
}

export interface Services { sms: SmsProvider; mailer: Mailer; push: PushProvider; gateway: PaymentGateway; storage: FileStorage }

export function createServices(cfg: Config, log: (msg: string) => void): Services {
  const gateway: PaymentGateway = cfg.paymentGateway === 'razorpay'
    ? new RazorpayGateway({ keyId: cfg.razorpay.keyId, keySecret: cfg.razorpay.keySecret, webhookSecret: cfg.razorpay.webhookSecret })
    : cfg.paymentGateway === 'disabled' ? new DisabledGateway() : new MockGateway(cfg.jwtSecret);
  const sms: SmsProvider = cfg.smsProvider === 'msg91' ? new Msg91Sms({ authKey: cfg.msg91.authKey, templateId: cfg.msg91.templateId }) : new ConsoleSms(log);
  return {
    sms,
    mailer: new ConsoleMailer(log),
    push: new NoopPush(),
    gateway,
    storage: new LocalStorage(cfg.uploadDir, cfg.publicUrl, cfg.jwtSecret),
  };
}
