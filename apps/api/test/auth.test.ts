import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectHttpError, SEED, startTestServer, type TestServer } from './helpers';
import { ConsoleMailer } from '../src/services';

let s: TestServer;
beforeAll(async () => { s = await startTestServer(); });
afterAll(async () => { await s.close(); });

describe('health and errors', () => {
  it('reports health', async () => {
    const res = await fetch(s.baseUrl.replace('/api/v1', '/health'));
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });
  it('returns the contract error shape for unknown routes', async () => {
    const res = await s.raw('GET', '/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('customer OTP sign-in', () => {
  it('rejects an invalid phone number with field details', async () => {
    const e = await expectHttpError(s.anon.auth.requestOtp('12345', 'CUSTOMER'), 422, 'VALIDATION_ERROR');
    expect(e.body?.details?.phone).toBeTruthy();
  });

  it('signs in a seeded customer and returns their profile', async () => {
    const { api } = await s.customer();
    const me = await api.auth.me();
    expect(me).toMatchObject({ phone: SEED.customerPhone, status: 'ACTIVE' });
  });

  it('registers a new customer on first verification', async () => {
    const { requestId } = await s.anon.auth.requestOtp('9000000001', 'CUSTOMER');
    const first = await s.anon.auth.verifyOtp(requestId, SEED.otp);
    expect(first.isNewUser).toBe(true);
    const again = await s.anon.auth.requestOtp('9000000001', 'CUSTOMER');
    expect((await s.anon.auth.verifyOtp(again.requestId, SEED.otp)).isNewUser).toBe(false);
  });

  it('counts wrong attempts, locks after three, and never reuses a verified request', async () => {
    const { requestId } = await s.anon.auth.requestOtp('9000000002', 'CUSTOMER');
    await expectHttpError(s.anon.auth.verifyOtp(requestId, '000000'), 422, 'INVALID_OTP');
    await expectHttpError(s.anon.auth.verifyOtp(requestId, '000000'), 422, 'INVALID_OTP');
    await expectHttpError(s.anon.auth.verifyOtp(requestId, '000000'), 429, 'TOO_MANY_ATTEMPTS');
    await expectHttpError(s.anon.auth.verifyOtp(requestId, SEED.otp), 429, 'TOO_MANY_ATTEMPTS');

    const ok = await s.anon.auth.requestOtp('9000000003', 'CUSTOMER');
    await s.anon.auth.verifyOtp(ok.requestId, SEED.otp);
    await expectHttpError(s.anon.auth.verifyOtp(ok.requestId, SEED.otp), 422, 'OTP_REQUEST_NOT_FOUND');
  });

  it('signs in a technician with a technician session', async () => {
    const { api } = await s.technician();
    expect(await api.auth.me()).toMatchObject({ phone: SEED.technicianPhone });
  });
});

describe('sessions', () => {
  it('rejects missing and forged tokens', async () => {
    await expectHttpError(s.anon.auth.me(), 401);
    await expectHttpError(s.client('not-a-token').auth.me(), 401);
  });

  it('rotates refresh tokens and revokes everything when an old one is replayed', async () => {
    const { requestId } = await s.anon.auth.requestOtp('9000000004', 'CUSTOMER');
    const { session } = await s.anon.auth.verifyOtp(requestId, SEED.otp);
    const next = await s.anon.auth.refresh(session.refreshToken);
    expect(next.accessToken).not.toBe(session.accessToken);
    await s.client(next.accessToken).auth.me();
    // Replaying the rotated token is treated as theft: all sessions for the user end.
    await expectHttpError(s.anon.auth.refresh(session.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
    await expectHttpError(s.anon.auth.refresh(next.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
    await expectHttpError(s.client(next.accessToken).auth.me(), 401);
  });

  it('ends the session on logout', async () => {
    const { requestId } = await s.anon.auth.requestOtp('9000000005', 'CUSTOMER');
    const { session } = await s.anon.auth.verifyOtp(requestId, SEED.otp);
    const api = s.client(session.accessToken);
    await api.auth.logout();
    await expectHttpError(api.auth.me(), 401);
    await expectHttpError(s.anon.auth.refresh(session.refreshToken), 401);
  });
});

describe('admin sign-in', () => {
  it('rejects a wrong password and an unknown email the same way', async () => {
    await expectHttpError(s.anon.auth.adminLogin('admin@fixit.in', 'wrong'), 401, 'INVALID_CREDENTIALS');
    await expectHttpError(s.anon.auth.adminLogin('nobody@fixit.in', SEED.adminPassword), 401, 'INVALID_CREDENTIALS');
  });

  it('signs in and returns the user with permissions', async () => {
    const res = await s.anon.auth.adminLogin('finance_manager@fixit.in', SEED.adminPassword);
    expect(res.user.role).toBe('FINANCE_MANAGER');
    expect(res.user.permissions.length).toBeGreaterThan(0);
    expect(await s.client(res.session.accessToken).auth.me()).toMatchObject({ email: 'finance_manager@fixit.in' });
  });

  it('asks for an MFA code when the account has MFA enabled', async () => {
    await expectHttpError(s.anon.auth.adminLogin('super_admin@fixit.in', SEED.adminPassword), 401, 'MFA_REQUIRED');
    await expectHttpError(s.anon.auth.adminLogin('super_admin@fixit.in', SEED.adminPassword, 'abc'), 401, 'INVALID_MFA_CODE');
  });

  it('resets a password with an emailed single-use token', async () => {
    const mailer = s.built.services.mailer as ConsoleMailer;
    await s.anon.auth.adminForgotPassword('customer_support@fixit.in');
    await s.anon.auth.adminForgotPassword('nobody@fixit.in'); // no error, no mail
    const mail = mailer.sent.at(-1)!;
    expect(mail.to).toBe('customer_support@fixit.in');
    const token = /token=([\w-]+)/.exec(mail.body)![1]!;
    await expectHttpError(s.anon.auth.adminResetPassword(token, 'weak'), 422, 'VALIDATION_ERROR');
    await s.anon.auth.adminResetPassword(token, 'NewPassw0rd');
    await expectHttpError(s.anon.auth.adminResetPassword(token, 'Another1Pass'), 422, 'INVALID_TOKEN');
    await expectHttpError(s.anon.auth.adminLogin('customer_support@fixit.in', SEED.adminPassword), 401);
    expect((await s.anon.auth.adminLogin('customer_support@fixit.in', 'NewPassw0rd')).user.role).toBe('CUSTOMER_SUPPORT');
  });
});

describe('idempotency', () => {
  it('replays the stored response for the same key and caller', async () => {
    const first = await s.raw('POST', '/auth/otp/request', { body: { phone: '9000000006', audience: 'CUSTOMER' }, headers: { 'Idempotency-Key': 'abc-123' } });
    const second = await s.raw('POST', '/auth/otp/request', { body: { phone: '9000000006', audience: 'CUSTOMER' }, headers: { 'Idempotency-Key': 'abc-123' } });
    expect((await first.json()).requestId).toBe((await second.json()).requestId);
  });
});
