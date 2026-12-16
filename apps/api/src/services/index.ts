/**
 * External service ports. Each has a safe development implementation; real providers are chosen in
 * docs/07-decisions-log.md (D-02 payments, D-04 SMS) and plug in here without touching route code.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Config } from '../config';

/* ---------------- SMS ---------------- */
export interface SmsProvider { send(phone: string, message: string): Promise<void> }
export class ConsoleSms implements SmsProvider {
  sent: { phone: string; message: string }[] = [];
  constructor(private log: (msg: string) => void) {}
  async send(phone: string, message: string) { this.sent.push({ phone, message }); this.log(`[sms] to ${phone.slice(0, 2)}******${phone.slice(-2)}`); }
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
  verify(input: { gatewayOrderId: string; gatewayPaymentId: string; signature: string }) {
    const expected = Buffer.from(this.sign(input.gatewayOrderId, input.gatewayPaymentId));
    const given = Buffer.from(String(input.signature ?? ''));
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
  private refunds = new Map<string, string>();
  async refund(input: { gatewayPaymentId: string; amount: number; reference: string }) {
    let refundId = this.refunds.get(input.reference);
    if (!refundId) { refundId = `rfnd_${randomBytes(8).toString('hex')}`; this.refunds.set(input.reference, refundId); }
    return { refundId };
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
    const a = Buffer.from(this.sig(key, expires));
    const b = Buffer.from(String(sig ?? ''));
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

export interface Services { sms: SmsProvider; mailer: Mailer; push: PushProvider; gateway: PaymentGateway; storage: FileStorage }

export function createServices(cfg: Config, log: (msg: string) => void): Services {
  return {
    sms: new ConsoleSms(log),
    mailer: new ConsoleMailer(log),
    push: new NoopPush(),
    gateway: new MockGateway(cfg.jwtSecret),
    storage: new LocalStorage(cfg.uploadDir, cfg.publicUrl, cfg.jwtSecret),
  };
}
