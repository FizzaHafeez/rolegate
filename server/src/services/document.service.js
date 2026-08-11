import { prisma } from '../lib/prisma.js';
import { ApiError } from '../lib/errors.js';
import { can, PERMISSIONS } from '../rbac/permissions.js';

const SELECT = {
  id: true,
  title: true,
  body: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: { id: true, name: true, email: true, role: true } },
};

/**
 * The scope of the query is derived from the caller's permissions, not from a
 * query parameter. A Viewer holds document:read:own only, so the `where` clause
 * is narrowed to their own rows before the query ever runs — there is no page of
 * results they could paginate into.
 */
export async function listDocuments({ actor, query }) {
  const scoped = can(actor.role, PERMISSIONS.DOCUMENT_READ_ANY)
    ? {}
    : { ownerId: actor.id };

  const where = {
    ...scoped,
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: 'insensitive' } },
            { body: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, data] = await prisma.$transaction([
    prisma.document.count({ where }),
    prisma.document.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: SELECT,
    }),
  ]);

  return {
    data,
    scope: scoped.ownerId ? 'own' : 'all',
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      hasNext: query.page * query.pageSize < total,
      hasPrev: query.page > 1,
    },
  };
}

export const findOwnerId = async (id) => {
  const row = await prisma.document.findUnique({ where: { id }, select: { ownerId: true } });
  return row?.ownerId ?? null;
};

export async function getDocument(id) {
  const doc = await prisma.document.findUnique({ where: { id }, select: SELECT });
  if (!doc) throw ApiError.notFound('That document does not exist.');
  return doc;
}

/** Ownership comes from the verified session, never from the request body. */
export const createDocument = ({ actor, input }) =>
  prisma.document.create({ data: { ...input, ownerId: actor.id }, select: SELECT });

export const updateDocument = ({ id, input }) =>
  prisma.document.update({ where: { id }, data: input, select: SELECT });

export const deleteDocument = async (id) => {
  await prisma.document.delete({ where: { id } });
  return { id, deleted: true };
};
