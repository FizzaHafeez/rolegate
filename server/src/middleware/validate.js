import { ApiError } from '../lib/errors.js';

/**
 * Runtime schema validation for every inbound payload. The parsed result
 * REPLACES the raw input, so unknown keys a client tried to smuggle in
 * (`role`, `status`, `tokenVersion`, `id`) are dropped before any handler
 * or Prisma call can see them.
 */
export const validate = (schemas) => (req, _res, next) => {
  try {
    for (const key of ['body', 'query', 'params']) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (!result.success) {
        throw ApiError.badRequest('Some fields need attention.', {
          [key]: result.error.issues.map((issue) => ({
            field: issue.path.join('.') || key,
            message: issue.message,
          })),
        });
      }
      if (key === 'query') {
        // req.query is a getter on Express 5 — mutate a mirror instead.
        req.validatedQuery = result.data;
      } else {
        req[key] = result.data;
      }
    }
    next();
  } catch (error) {
    next(error);
  }
};
