import type { Customer, Technician } from '../../types';
import { db } from '../db';
import { currentUser, makeSession } from '../domain/auth';
import { ADMIN_PASSWORD } from '../seed/users';
import { fail, parsePrincipal, route, uid, validation } from '../util';

export const MOCK_OTP = '123456';
const OTP_TTL_MS = 300_000;
const MAX_ATTEMPTS = 3;

export const authHandlers = [
  route('post', '/auth/otp/request', async (ctx) => {
    const { phone, audience } = await ctx.body<{ phone?: string; audience?: 'CUSTOMER' | 'TECHNICIAN' }>();
    const digits = (phone ?? '').replace(/\D/g, '').replace(/^91/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) validation('Enter a valid 10-digit Indian mobile number', { phone: ['Invalid mobile number'] });
    if (audience !== 'CUSTOMER' && audience !== 'TECHNICIAN') validation('audience must be CUSTOMER or TECHNICIAN', { audience: ['Invalid'] });
    const id = uid('otp');
    db.otpRequests[id] = { id, phone: digits, audience, attempts: 0, createdAt: Date.now(), verified: false };
    return { requestId: id, resendAfterSeconds: 30, expiresInSeconds: 300 };
  }),

  route('post', '/auth/otp/verify', async (ctx) => {
    const { requestId, otp } = await ctx.body<{ requestId?: string; otp?: string }>();
    const req = requestId ? db.otpRequests[requestId] : undefined;
    if (!req) fail(422, 'OTP_REQUEST_NOT_FOUND', 'Please request a new OTP', { requestId: ['Unknown or expired request'] });
    if (req.attempts >= MAX_ATTEMPTS) fail(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.');
    if (Date.now() - req.createdAt > OTP_TTL_MS) fail(422, 'OTP_EXPIRED', 'This OTP has expired. Please request a new one.', { otp: ['Expired'] });
    if ((otp ?? '').trim() !== MOCK_OTP) {
      req.attempts += 1;
      const left = MAX_ATTEMPTS - req.attempts;
      if (left <= 0) fail(429, 'TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.');
      fail(422, 'INVALID_OTP', `Incorrect OTP. ${left} attempt${left === 1 ? '' : 's'} left.`, { otp: ['Incorrect OTP'] });
    }
    req.verified = true;
    if (req.audience === 'CUSTOMER') {
      let c = db.customers.find((x) => x.phone === req.phone);
      const isNewUser = !c;
      if (!c) {
        c = { id: uid('cust'), name: `Customer ${req.phone.slice(-4)}`, phone: req.phone, email: null, avatarUrl: null, status: 'ACTIVE', createdAt: new Date().toISOString(), bookingsCount: 0, ordersCount: 0, totalSpent: 0, rating: null } satisfies Customer;
        db.customers.unshift(c);
        db.addresses[c.id] = [];
      }
      if (c.status === 'INACTIVE') fail(403, 'ACCOUNT_DISABLED', 'This account has been deactivated. Please contact support.');
      return { session: makeSession({ type: 'customer', id: c.id }), isNewUser };
    }
    let t = db.technicians.find((x) => x.phone === req.phone);
    const isNewUser = !t;
    if (!t) {
      t = {
        id: uid('tech'), name: '', phone: req.phone, email: null, avatarUrl: null, kycStatus: 'SUBMITTED', online: false, active: false, skills: [], categoryIds: [], serviceAreaIds: [],
        rating: 0, ratingCount: 0, jobsCompleted: 0, jobsThisMonth: 0, experienceYears: 0, joinedAt: new Date().toISOString(), lastActiveAt: null, currentLoad: 0, bank: null, kycDocuments: [], rejectionReason: null,
      } satisfies Technician;
      db.technicians.push(t);
    }
    return { session: makeSession({ type: 'technician', id: t.id }), isNewUser };
  }),

  route('post', '/auth/refresh', async (ctx) => {
    const { refreshToken } = await ctx.body<{ refreshToken?: string }>();
    const p = parsePrincipal(refreshToken);
    if (!p || !refreshToken?.startsWith('mock.refresh.')) fail(401, 'INVALID_REFRESH_TOKEN', 'Session expired. Please sign in again.');
    return makeSession(p);
  }),

  route('post', '/auth/logout', () => undefined),

  route('post', '/auth/admin/login', async (ctx) => {
    const { email, password, mfaCode } = await ctx.body<{ email?: string; password?: string; mfaCode?: string }>();
    const user = db.adminUsers.find((u) => u.email.toLowerCase() === (email ?? '').trim().toLowerCase());
    if (!user || password !== ADMIN_PASSWORD) fail(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    if (user.status !== 'ACTIVE') fail(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');
    if (user.mfaEnabled && !mfaCode) fail(401, 'MFA_REQUIRED', 'Enter the 6-digit code from your authenticator app');
    if (user.mfaEnabled && mfaCode && !/^\d{6}$/.test(mfaCode)) fail(401, 'INVALID_MFA_CODE', 'That code is not valid');
    user.lastLoginAt = new Date().toISOString();
    return { session: makeSession({ type: 'admin', id: user.id }), user, mfaRequired: false };
  }),

  route('post', '/auth/admin/forgot-password', async (ctx) => {
    const { email } = await ctx.body<{ email?: string }>();
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) validation('Enter a valid email address', { email: ['Invalid email'] });
    return undefined; // always 204 so emails cannot be enumerated
  }),

  route('post', '/auth/admin/reset-password', async (ctx) => {
    const { token, password } = await ctx.body<{ token?: string; password?: string }>();
    if (!token) fail(422, 'INVALID_TOKEN', 'This reset link is invalid or has expired', { token: ['Invalid'] });
    if (!password || password.length < 8 || !/[A-Z]/.test(password) || !/\d/.test(password)) validation('Password must be at least 8 characters with an uppercase letter and a number', { password: ['Too weak'] });
    return undefined;
  }),

  route('get', '/auth/me', (ctx) => currentUser(ctx)),

  route('post', '/auth/devices', async (ctx) => {
    const p = parsePrincipal(ctx.request.headers.get('Authorization'));
    const { fcmToken, platform } = await ctx.body<{ fcmToken?: string; platform?: 'ANDROID' | 'IOS' | 'WEB' }>();
    if (!fcmToken) validation('fcmToken is required', { fcmToken: ['Required'] });
    if (p) db.devices.push({ userId: p.id, fcmToken, platform: platform ?? 'WEB', registeredAt: new Date().toISOString() });
    return undefined;
  }),
];
