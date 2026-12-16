/** Auth: phone OTP for customers and technicians, email + password (+ MFA) for admins, token refresh. */
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import type { Customer, Technician } from '@fixit/api-client';
import { currentPrincipal, currentUser } from '../auth/guards';
import { hashPassword, issueSession, revokeAllSessions, revokeSession, rotateRefreshToken, sha256, verifyPassword } from '../auth/tokens';
import { fail, validation } from '../http/errors';
import { failAfterSaving, route, type RouteDef } from '../http/route';
import { addMinutes, iso, uid } from '../http/util';

const OTP_TTL_SECONDS = 300;
const OTP_RESEND_SECONDS = 30;
const MAX_ATTEMPTS = 3;
const MAX_REQUESTS_PER_WINDOW = 5;
const REQUEST_WINDOW_MINUTES = 15;
const RESET_TTL_MINUTES = 30;

const otpHash = (requestId: string, code: string) => sha256(`${requestId}:${code}`);

/** RFC 6238 TOTP (SHA-1, 30 s step, 6 digits); accepts the previous and next step for clock drift. */
export function verifyTotp(secretHex: string, code: string, now = Date.now()): boolean {
  const key = Buffer.from(secretHex, 'hex');
  for (const drift of [-1, 0, 1]) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000) + drift));
    const h = createHmac('sha1', key).update(counter).digest();
    const o = h[h.length - 1]! & 0xf;
    const bin = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
    if (String(bin % 1_000_000).padStart(6, '0') === code) return true;
  }
  return false;
}

export const authRoutes: RouteDef[] = [
  route('post', '/auth/otp/request', async (ctx) => {
    const { phone, audience } = await ctx.body<{ phone?: string; audience?: 'CUSTOMER' | 'TECHNICIAN' }>();
    const digits = String(phone ?? '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) validation('Enter a valid 10-digit Indian mobile number', { phone: ['Invalid mobile number'] });
    if (audience !== 'CUSTOMER' && audience !== 'TECHNICIAN') validation('audience must be CUSTOMER or TECHNICIAN', { audience: ['Invalid'] });

    const recent = await ctx.store.otpRequests.find({ phone: digits, createdAt: { gte: addMinutes(new Date(), -REQUEST_WINDOW_MINUTES) } });
    if (recent.length >= MAX_REQUESTS_PER_WINDOW) fail(429, 'TOO_MANY_REQUESTS', 'Too many OTP requests. Please try again in a few minutes.');
    const last = recent[0];
    if (last && Date.now() - new Date(last.createdAt).getTime() < OTP_RESEND_SECONDS * 1000 && ctx.cfg.otpMode === 'sms') {
      fail(429, 'RESEND_TOO_SOON', `Please wait ${OTP_RESEND_SECONDS} seconds before requesting another OTP.`);
    }

    const id = uid('otp');
    const code = ctx.cfg.otpMode === 'fixed' ? ctx.cfg.fixedOtp : String(randomInt(0, 1_000_000)).padStart(6, '0');
    const now = new Date();
    ctx.store.otpRequests.add({ id, phone: digits, audience, codeHash: otpHash(id, code), attempts: 0, createdAt: iso(now), expiresAt: iso(addMinutes(now, OTP_TTL_SECONDS / 60)), verified: false });
    if (ctx.cfg.otpMode === 'sms') {
      ctx.afterCommit(() => ctx.services.sms.send(digits, `${code} is your FixiT verification code. It expires in 5 minutes. Do not share it with anyone.`));
    }
    return { requestId: id, resendAfterSeconds: OTP_RESEND_SECONDS, expiresInSeconds: OTP_TTL_SECONDS };
  }, { rateLimit: 20 }),

  route('post', '/auth/otp/verify', async (ctx) => {
    const { requestId, otp } = await ctx.body<{ requestId?: string; otp?: string }>();
    const req = await ctx.store.otpRequests.get(requestId);
    if (!req || req.verified) fail(422, 'OTP_REQUEST_NOT_FOUND', 'Please request a new OTP', { requestId: ['Unknown or expired request'] });
    if (req.attempts >= MAX_ATTEMPTS) fail(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.');
    if (Date.now() > new Date(req.expiresAt).getTime()) fail(422, 'OTP_EXPIRED', 'This OTP has expired. Please request a new one.', { otp: ['Expired'] });
    if (otpHash(req.id, String(otp ?? '').trim()) !== req.codeHash) {
      req.attempts += 1;
      const left = MAX_ATTEMPTS - req.attempts;
      if (left <= 0) failAfterSaving(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.');
      failAfterSaving(422, 'INVALID_OTP', `Incorrect OTP. ${left} attempt${left === 1 ? '' : 's'} left.`, { otp: ['Incorrect OTP'] });
    }
    req.verified = true;
    const ua = ctx.header('user-agent');

    if (req.audience === 'CUSTOMER') {
      let c = await ctx.store.customers.findOne({ phone: req.phone });
      const isNewUser = !c;
      if (!c) {
        c = ctx.store.customers.add({ id: uid('cust'), name: '', phone: req.phone, email: null, avatarUrl: null, status: 'ACTIVE', createdAt: iso(new Date()), bookingsCount: 0, ordersCount: 0, totalSpent: 0, rating: null } satisfies Customer);
      }
      if (c.status === 'INACTIVE') fail(403, 'ACCOUNT_DISABLED', 'This account has been deactivated. Please contact support.');
      return { session: await issueSession(ctx.cfg, ctx.store, { type: 'customer', id: c.id }, ua), isNewUser };
    }

    let t = await ctx.store.technicians.findOne({ phone: req.phone });
    const isNewUser = !t;
    if (!t) {
      t = ctx.store.technicians.add({
        id: uid('tech'), name: '', phone: req.phone, email: null, avatarUrl: null, kycStatus: 'SUBMITTED', online: false, active: false, skills: [], categoryIds: [], serviceAreaIds: [],
        rating: 0, ratingCount: 0, jobsCompleted: 0, jobsThisMonth: 0, experienceYears: 0, joinedAt: iso(new Date()), lastActiveAt: null, currentLoad: 0, bank: null, kycDocuments: [], rejectionReason: null,
      } satisfies Technician);
    }
    if (t.kycStatus === 'SUSPENDED') fail(403, 'ACCOUNT_DISABLED', 'This account has been suspended. Please contact support.');
    return { session: await issueSession(ctx.cfg, ctx.store, { type: 'technician', id: t.id }, ua), isNewUser };
  }, { rateLimit: 30 }),

  route('post', '/auth/refresh', async (ctx) => {
    const { refreshToken } = await ctx.body<{ refreshToken?: string }>();
    const session = await rotateRefreshToken(ctx.cfg, ctx.store, refreshToken);
    // Revocations made while rejecting a reused token must be kept.
    if (!session) failAfterSaving(401, 'INVALID_REFRESH_TOKEN', 'Session expired. Please sign in again.');
    return session;
  }, { rateLimit: 60 }),

  route('post', '/auth/logout', async (ctx) => {
    if (ctx.principal?.sessionId) await revokeSession(ctx.store, ctx.principal.sessionId);
    return undefined;
  }),

  route('post', '/auth/admin/login', async (ctx) => {
    const { email, password, mfaCode } = await ctx.body<{ email?: string; password?: string; mfaCode?: string }>();
    const user = await ctx.store.adminUsers.findOne({ email: String(email ?? '').trim().toLowerCase() });
    const cred = user ? await ctx.store.adminCredentials.get(user.id) : undefined;
    // Always run a hash comparison so response time does not reveal whether the email exists.
    const ok = await verifyPassword(String(password ?? ''), cred?.passwordHash ?? 'scrypt$00$00');
    if (!user || !cred || !ok) fail(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    if (user.status !== 'ACTIVE') fail(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');
    if (user.mfaEnabled) {
      if (!mfaCode) fail(401, 'MFA_REQUIRED', 'Enter the 6-digit code from your authenticator app');
      if (!/^\d{6}$/.test(mfaCode)) fail(401, 'INVALID_MFA_CODE', 'That code is not valid');
      if (cred.mfaSecret) {
        if (!verifyTotp(cred.mfaSecret, mfaCode)) fail(401, 'INVALID_MFA_CODE', 'That code is not valid');
      } else if (ctx.cfg.env === 'production') {
        // The contract has no MFA enrolment endpoint yet; never accept an unverifiable code in production.
        fail(403, 'MFA_NOT_ENROLLED', 'Two-step verification is not set up for this account. Contact a super admin.');
      }
    }
    user.lastLoginAt = iso(new Date());
    return { session: await issueSession(ctx.cfg, ctx.store, { type: 'admin', id: user.id }, ctx.header('user-agent')), user, mfaRequired: false };
  }, { rateLimit: 10 }),

  route('post', '/auth/admin/forgot-password', async (ctx) => {
    const { email } = await ctx.body<{ email?: string }>();
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) validation('Enter a valid email address', { email: ['Invalid email'] });
    const user = await ctx.store.adminUsers.findOne({ email: email.trim().toLowerCase() });
    if (user && user.status === 'ACTIVE') {
      const token = randomBytes(32).toString('base64url');
      ctx.store.passwordResets.add({ id: uid('rst'), adminId: user.id, tokenHash: sha256(token), expiresAt: iso(addMinutes(new Date(), RESET_TTL_MINUTES)), usedAt: null });
      // Only a configured origin may appear in the emailed link; never echo an arbitrary Origin header.
      const asked = ctx.header('origin');
      const origin = (asked && ctx.cfg.corsOrigins.includes(asked) ? asked : ctx.cfg.corsOrigins[0]) ?? ctx.cfg.publicUrl;
      ctx.afterCommit(() => ctx.services.mailer.send(user.email, 'Reset your FixiT admin password', `Use this link within ${RESET_TTL_MINUTES} minutes to choose a new password:\n${origin}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email.`));
    }
    return undefined; // always 204 so emails cannot be enumerated
  }, { rateLimit: 5 }),

  route('post', '/auth/admin/reset-password', async (ctx) => {
    const { token, password } = await ctx.body<{ token?: string; password?: string }>();
    const reset = token ? await ctx.store.passwordResets.findOne({ tokenHash: sha256(token) }) : undefined;
    if (!reset || reset.usedAt || new Date(reset.expiresAt).getTime() < Date.now()) fail(422, 'INVALID_TOKEN', 'This reset link is invalid or has expired', { token: ['Invalid'] });
    if (!password || password.length < 8 || !/[A-Z]/.test(password) || !/\d/.test(password)) validation('Password must be at least 8 characters with an uppercase letter and a number', { password: ['Too weak'] });
    const cred = await ctx.store.adminCredentials.get(reset.adminId);
    const passwordHash = await hashPassword(password);
    if (cred) { cred.passwordHash = passwordHash; cred.updatedAt = iso(new Date()); }
    else ctx.store.adminCredentials.add({ passwordHash, updatedAt: iso(new Date()) }, { id: reset.adminId });
    reset.usedAt = iso(new Date());
    await revokeAllSessions(ctx.store, reset.adminId);
    return undefined;
  }, { rateLimit: 10 }),

  route('get', '/auth/me', (ctx) => currentUser(ctx)),

  route('post', '/auth/devices', async (ctx) => {
    const p = await currentPrincipal(ctx);
    const { fcmToken, platform } = await ctx.body<{ fcmToken?: string; platform?: 'ANDROID' | 'IOS' | 'WEB' }>();
    if (!fcmToken || fcmToken.length > 4096) validation('fcmToken is required', { fcmToken: ['Required'] });
    const plat = platform === 'ANDROID' || platform === 'IOS' ? platform : 'WEB';
    await ctx.store.devices.put(fcmToken, { userId: p.id, fcmToken, platform: plat, registeredAt: iso(new Date()) }, p.id);
    return undefined;
  }),
];
