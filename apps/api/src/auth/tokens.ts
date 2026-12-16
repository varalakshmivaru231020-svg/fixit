/** Access tokens (JWT HS256), refresh tokens (opaque, stored hashed, rotated) and password hashing (scrypt). */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';
import type { Session } from '@fixit/api-client';
import type { Config } from '../config';
import type { AppStore } from '../store/store';
import { addDays, addMinutes, iso, uid } from '../http/util';

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export type PrincipalType = 'admin' | 'customer' | 'technician';
export interface Principal { type: PrincipalType; id: string; sessionId?: string }

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string | undefined | null): Promise<boolean> {
  const [scheme, saltHex, keyHex] = (stored ?? '').split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(expected, actual);
}

const key = (cfg: Config) => new TextEncoder().encode(cfg.jwtSecret);

/** Creates a session row and returns the token pair. */
export async function issueSession(cfg: Config, store: AppStore, p: Principal, userAgent?: string | null): Promise<Session> {
  const sessionId = uid('ses');
  const refreshToken = `${sessionId}.${randomBytes(32).toString('base64url')}`;
  const expiresAt = addMinutes(new Date(), cfg.accessTokenMinutes);
  store.sessions.add({
    id: sessionId, principalType: p.type, principalId: p.id, tokenHash: sha256(refreshToken),
    createdAt: iso(new Date()), expiresAt: iso(addDays(new Date(), cfg.refreshTokenDays)), revokedAt: null, userAgent: userAgent ?? null,
  });
  const accessToken = await new SignJWT({ typ: p.type, sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(p.id).setIssuedAt().setIssuer('fixit-api').setExpirationTime(expiresAt).sign(key(cfg));
  return { accessToken, refreshToken, expiresAt: iso(expiresAt) };
}

/** Verifies an access token. Returns null for anything invalid or expired. */
export async function verifyAccessToken(cfg: Config, token: string | undefined | null): Promise<Principal | null> {
  if (!token) return null;
  const raw = token.replace(/^Bearer\s+/i, '').trim();
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw, key(cfg), { issuer: 'fixit-api', algorithms: ['HS256'] });
    const type = payload.typ;
    if ((type !== 'admin' && type !== 'customer' && type !== 'technician') || typeof payload.sub !== 'string') return null;
    return { type, id: payload.sub, sessionId: typeof payload.sid === 'string' ? payload.sid : undefined };
  } catch {
    return null;
  }
}

/**
 * Rotates a refresh token: the old session is revoked and a new pair is issued.
 * Presenting a revoked token revokes every session of that principal (token theft response).
 */
export async function rotateRefreshToken(cfg: Config, store: AppStore, refreshToken: string | undefined): Promise<Session | null> {
  if (!refreshToken) return null;
  const session = await store.sessions.findOne({ tokenHash: sha256(refreshToken) });
  if (!session) return null;
  if (session.revokedAt) {
    for (const s of await store.sessions.find({ principalId: session.principalId })) if (!s.revokedAt) s.revokedAt = iso(new Date());
    return null;
  }
  if (new Date(session.expiresAt).getTime() < Date.now()) return null;
  session.revokedAt = iso(new Date());
  return issueSession(cfg, store, { type: session.principalType, id: session.principalId }, session.userAgent);
}

export async function revokeSession(store: AppStore, sessionId: string | undefined): Promise<void> {
  const s = await store.sessions.get(sessionId);
  if (s && !s.revokedAt) s.revokedAt = iso(new Date());
}

export async function revokeAllSessions(store: AppStore, principalId: string): Promise<void> {
  for (const s of await store.sessions.find({ principalId })) if (!s.revokedAt) s.revokedAt = iso(new Date());
}
