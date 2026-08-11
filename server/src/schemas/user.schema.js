import { z } from 'zod';
import { ROLE_LIST, ACCOUNT_STATUS } from '../rbac/permissions.js';

export const idParamSchema = z.object({ id: z.string().uuid('Unknown user.') });

const SORTABLE = ['name', 'email', 'role', 'status', 'createdAt', 'lastLoginAt'];

export const listUsersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(10),
    search: z.string().trim().max(120).optional(),
    role: z.enum(ROLE_LIST).optional(),
    status: z.nativeEnum(ACCOUNT_STATUS).optional(),
    // Allow-listed to keep the column name out of untrusted hands entirely.
    sortBy: z.enum(SORTABLE).default('createdAt'),
    sortDir: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

/** The role-change payload is validated just as strictly as any user input. */
export const changeRoleSchema = z
  .object({ role: z.enum(ROLE_LIST, { errorMap: () => ({ message: 'Pick a valid role.' }) }) })
  .strict();

export const changeStatusSchema = z
  .object({ status: z.nativeEnum(ACCOUNT_STATUS) })
  .strict();

export const auditQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
