import { prisma } from '../lib/prisma.js';
import { ApiError } from '../lib/errors.js';
import { hashPassword, verifyPassword, burnCycles } from '../lib/password.js';
import {
  createRefreshToken,
  hashToken,
  refreshExpiryDate,
  signAccessToken,
} from '../lib/tokens.js';
import { DEFAULT_ROLE, ACCOUNT_STATUS } from '../rbac/permissions.js';
import { recordAudit } from './audit.service.js';

export const PUBLIC_USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  lastLoginAt: true,
};

/**
 * Registration.
 *
 * The role is hard-coded to DEFAULT_ROLE here. There is no code path in which a
 * value from `input` can reach the `role` column: the schema is `.strict()` so a
 * `role` key is rejected, and this insert names every column explicitly.
 */
export async function registerUser(input, context = {}) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) {
    throw ApiError.conflict('An account with that email already exists.');
  }

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role: DEFAULT_ROLE,
      status: ACCOUNT_STATUS.ACTIVE,
    },
    select: PUBLIC_USER_FIELDS,
  });

  await recordAudit({
    action: 'USER_REGISTERED',
    actorId: user.id,
    targetId: user.id,
    detail: { role: DEFAULT_ROLE },
    ip: context.ip,
  });

  return user;
}

export async function authenticateWithPassword(input, context = {}) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  if (!user) {
    await burnCycles(); // equalise timing so email enumeration is not free
    throw ApiError.unauthorized('Email or password is incorrect.');
  }

  const ok = await verifyPassword(input.password, user.passwordHash);
  if (!ok) throw ApiError.unauthorized('Email or password is incorrect.');

  // An inactive account cannot start a new session, and thanks to the status
  // check in authenticate() it cannot use an existing one either.
  if (user.status !== ACCOUNT_STATUS.ACTIVE) {
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'This account is inactive. Contact an admin.');
  }

  const fresh = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: { ...PUBLIC_USER_FIELDS, tokenVersion: true },
  });

  const session = await issueSession(fresh, context);

  await recordAudit({ action: 'USER_LOGIN', actorId: user.id, targetId: user.id, ip: context.ip });

  return { user: strip(fresh), ...session };
}

/** Mints an access token and a rotating refresh token bound to a DB session row. */
export async function issueSession(user, context = {}) {
  const { token, tokenHash } = createRefreshToken();

  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: refreshExpiryDate(),
      userAgent: context.userAgent?.slice(0, 255),
      ip: context.ip,
    },
  });

  return { accessToken: signAccessToken(user), refreshToken: token };
}

/**
 * Refresh with rotation. The presented token is revoked as it is exchanged, so a
 * replayed token is dead on arrival. Role and status are re-checked here too.
 */
export async function rotateSession(presentedToken, context = {}) {
  if (!presentedToken) throw ApiError.unauthorized('No session to refresh.');

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(presentedToken) },
    include: { user: { select: { ...PUBLIC_USER_FIELDS, tokenVersion: true } } },
  });

  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    throw ApiError.unauthorized('Session expired. Sign in again.');
  }
  if (session.user.status !== ACCOUNT_STATUS.ACTIVE) {
    throw new ApiError(403, 'ACCOUNT_INACTIVE', 'This account is inactive.');
  }

  const { token, tokenHash } = createRefreshToken();

  await prisma.$transaction([
    prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    }),
    prisma.session.create({
      data: {
        userId: session.userId,
        tokenHash,
        expiresAt: refreshExpiryDate(),
        userAgent: context.userAgent?.slice(0, 255),
        ip: context.ip,
      },
    }),
  ]);

  return {
    user: strip(session.user),
    accessToken: signAccessToken(session.user),
    refreshToken: token,
  };
}

/** Server-side logout: the session row is revoked, not merely forgotten. */
export async function revokeSession(presentedToken, actorId, ip) {
  if (presentedToken) {
    await prisma.session.updateMany({
      where: { tokenHash: hashToken(presentedToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  if (actorId) {
    await recordAudit({ action: 'USER_LOGOUT', actorId, targetId: actorId, ip });
  }
}

/**
 * Kills every session a user holds and invalidates outstanding access tokens by
 * bumping tokenVersion. Called on role change, deactivation and password change.
 */
export async function revokeAllSessions(userId, tx = prisma) {
  await tx.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await tx.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
  });
}

export async function changeOwnPassword(userId, input) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw ApiError.notFound('Account not found.');

  const ok = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!ok) throw ApiError.badRequest('Current password is incorrect.');

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(input.newPassword) },
    });
    await revokeAllSessions(userId, tx);
  });
}

const strip = ({ tokenVersion, ...rest }) => rest;
