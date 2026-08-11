import { prisma } from '../lib/prisma.js';

/** Audit writes must never break the request that triggered them. */
export async function recordAudit(entry, tx = prisma) {
  try {
    await tx.auditLog.create({
      data: {
        action: entry.action,
        actorId: entry.actorId ?? null,
        targetId: entry.targetId ?? null,
        detail: entry.detail ?? undefined,
        ip: entry.ip ?? null,
      },
    });
  } catch (error) {
    console.error('[rolegate] audit write failed', error?.message);
  }
}

export async function listAudit({ page, pageSize }) {
  const [total, rows] = await prisma.$transaction([
    prisma.auditLog.count(),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        action: true,
        detail: true,
        createdAt: true,
        actor: { select: { id: true, name: true, email: true, role: true } },
        target: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  return {
    data: rows,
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
