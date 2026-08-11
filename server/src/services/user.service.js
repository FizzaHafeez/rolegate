import { prisma } from '../lib/prisma.js';
import { ApiError } from '../lib/errors.js';
import { ROLES, ACCOUNT_STATUS } from '../rbac/permissions.js';
import { PUBLIC_USER_FIELDS, revokeAllSessions } from './auth.service.js';
import { recordAudit } from './audit.service.js';

/**
 * Paginated user list.
 *
 * Filtering, sorting and paging all happen in the database — `where`, `orderBy`,
 * `skip` and `take` — never by fetching every row and slicing in JS. The count
 * and the page run as one transaction so the total matches the rows returned.
 * `_count.documents` is an aggregate on the same query, so listing N users does
 * not fire N follow-up queries.
 */
export async function listUsers(query) {
  const { page, pageSize, search, role, status, sortBy, sortDir } = query;

  const where = {
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { [sortBy]: sortDir },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { ...PUBLIC_USER_FIELDS, _count: { select: { documents: true } } },
    }),
  ]);

  return {
    data: rows.map(({ _count, ...user }) => ({ ...user, documentCount: _count.documents })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      hasNext: page * pageSize < total,
      hasPrev: page > 1,
    },
  };
}

export async function getUserById(id) {
  const user = await prisma.user.findUnique({ where: { id }, select: PUBLIC_USER_FIELDS });
  if (!user) throw ApiError.notFound('That user does not exist.');
  return user;
}

/** How many admins are still able to sign in right now. */
async function activeAdminCount(tx = prisma) {
  return tx.user.count({ where: { role: ROLES.ADMIN, status: ACCOUNT_STATUS.ACTIVE } });
}

/**
 * Refuses any change that would leave the organisation with no admin who can
 * sign in, and refuses self-demotion / self-deactivation outright. Without this
 * one API call could permanently orphan the dashboard.
 */
async function assertLastAdminSafe({ tx, target, nextRole, nextStatus }) {
  const wasUsableAdmin =
    target.role === ROLES.ADMIN && target.status === ACCOUNT_STATUS.ACTIVE;
  const willBeUsableAdmin =
    (nextRole ?? target.role) === ROLES.ADMIN &&
    (nextStatus ?? target.status) === ACCOUNT_STATUS.ACTIVE;

  if (!wasUsableAdmin || willBeUsableAdmin) return;

  const remaining = await activeAdminCount(tx);
  if (remaining <= 1) {
    throw ApiError.conflict(
      'This is the last active admin. Promote another admin first, then change this one.',
    );
  }
}

export async function changeUserRole({ actor, targetId, role, ip }) {
  if (actor.id === targetId) {
    throw ApiError.conflict('You cannot change your own role. Ask another admin.');
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true, status: true, email: true },
    });
    if (!target) throw ApiError.notFound('That user does not exist.');

    if (target.role === role) {
      // Idempotent: repeating the call is a no-op that still returns the record.
      return tx.user.findUnique({ where: { id: targetId }, select: PUBLIC_USER_FIELDS });
    }

    await assertLastAdminSafe({ tx, target, nextRole: role });

    const updated = await tx.user.update({
      where: { id: targetId },
      data: { role },
      select: PUBLIC_USER_FIELDS,
    });

    // A demoted user must not keep using the access they had a second ago.
    await revokeAllSessions(targetId, tx);

    await recordAudit(
      {
        action: 'ROLE_CHANGED',
        actorId: actor.id,
        targetId,
        detail: { from: target.role, to: role },
        ip,
      },
      tx,
    );

    return updated;
  });
}

export async function changeUserStatus({ actor, targetId, status, ip }) {
  if (actor.id === targetId) {
    throw ApiError.conflict('You cannot deactivate your own account.');
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true, status: true },
    });
    if (!target) throw ApiError.notFound('That user does not exist.');

    if (target.status === status) {
      return tx.user.findUnique({ where: { id: targetId }, select: PUBLIC_USER_FIELDS });
    }

    await assertLastAdminSafe({ tx, target, nextStatus: status });

    const updated = await tx.user.update({
      where: { id: targetId },
      data: { status },
      select: PUBLIC_USER_FIELDS,
    });

    if (status === ACCOUNT_STATUS.INACTIVE) {
      await revokeAllSessions(targetId, tx);
    }

    await recordAudit(
      {
        action: 'STATUS_CHANGED',
        actorId: actor.id,
        targetId,
        detail: { from: target.status, to: status },
        ip,
      },
      tx,
    );

    return updated;
  });
}

export async function deleteUser({ actor, targetId, ip }) {
  if (actor.id === targetId) {
    throw ApiError.conflict('You cannot delete your own account.');
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true, status: true, email: true },
    });
    if (!target) throw ApiError.notFound('That user does not exist.');

    await assertLastAdminSafe({ tx, target, nextStatus: ACCOUNT_STATUS.INACTIVE });

    await tx.user.delete({ where: { id: targetId } });

    await recordAudit(
      { action: 'USER_DELETED', actorId: actor.id, detail: { email: target.email }, ip },
      tx,
    );

    return { id: targetId, deleted: true };
  });
}

export async function updateOwnProfile(userId, input) {
  if (input.email) {
    const clash = await prisma.user.findFirst({
      where: { email: input.email, NOT: { id: userId } },
      select: { id: true },
    });
    if (clash) throw ApiError.conflict('That email is already in use.');
  }

  // Named columns only — `role`, `status` and `tokenVersion` are unreachable here.
  return prisma.user.update({
    where: { id: userId },
    data: { ...(input.name ? { name: input.name } : {}), ...(input.email ? { email: input.email } : {}) },
    select: PUBLIC_USER_FIELDS,
  });
}

export async function workforceStats() {
  const [byRole, byStatus, total] = await prisma.$transaction([
    prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
    prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.user.count(),
  ]);

  const shape = (rows, key) =>
    Object.fromEntries(rows.map((row) => [row[key], row._count._all]));

  return { total, byRole: shape(byRole, 'role'), byStatus: shape(byStatus, 'status') };
}
