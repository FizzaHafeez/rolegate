import { prisma } from '../lib/prisma.js';
import { ApiError } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/tokens.js';
import { COOKIE_NAMES } from '../config/env.js';
import { ACCOUNT_STATUS } from '../rbac/permissions.js';

/**
 * Establishes WHO the requester is.
 *
 * The access token is read from an httpOnly cookie the browser cannot script.
 * The token proves identity only; role and status are loaded fresh from the
 * database on every request, which is what makes demotion and deactivation take
 * effect on the very next call rather than whenever the JWT happens to expire.
 */
export const authenticate = async (req, _res, next) => {
  try {
    const token = req.cookies?.[COOKIE_NAMES.access];
    if (!token) throw ApiError.unauthorized('No active session.');

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw ApiError.unauthorized('Session expired. Sign in again.');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        tokenVersion: true,
        createdAt: true,
        lastLoginAt: true,
      },
    });

    if (!user) throw ApiError.unauthorized('Session no longer valid.');

    // Revocation check — role change, deactivation, password change or
    // "sign out everywhere" all bump tokenVersion.
    if (user.tokenVersion !== payload.tv) {
      throw ApiError.unauthorized('Your access changed. Sign in again.');
    }

    if (user.status !== ACCOUNT_STATUS.ACTIVE) {
      throw new ApiError(403, 'ACCOUNT_INACTIVE', 'This account is inactive. Contact an admin.');
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

/** Attaches req.user when a valid session exists, but never rejects. */
export const optionalAuth = async (req, res, next) => {
  if (!req.cookies?.[COOKIE_NAMES.access]) return next();
  return authenticate(req, res, (err) => (err ? next() : next()));
};
