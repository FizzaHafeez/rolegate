import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

/**
 * Access token. Deliberately carries only an identifier and a token version —
 * NOT the role. The role is re-read from the database on every single request,
 * so a demotion takes effect immediately instead of at token expiry.
 */
export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, tv: user.tokenVersion },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.ACCESS_TOKEN_TTL, issuer: 'rolegate', audience: 'rolegate-api' },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: 'rolegate',
    audience: 'rolegate-api',
  });
}

/** Opaque refresh token; only its hash is ever persisted. */
export function createRefreshToken() {
  const token = crypto.randomBytes(48).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

export const createCsrfToken = () => crypto.randomBytes(24).toString('base64url');

/** Timing-safe string compare for the CSRF double-submit check. */
export function safeEqual(a = '', b = '') {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const refreshExpiryDate = () =>
  new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
