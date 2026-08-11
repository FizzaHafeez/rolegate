import { ApiError } from '../lib/errors.js';
import { can, canAny, ROLE_PERMISSIONS } from '../rbac/permissions.js';

/**
 * Establishes WHAT the requester may do — the single reusable authorization
 * layer every role-sensitive route passes through.
 *
 * Routes declare a permission, never a role. The role used for the decision is
 * `req.user.role`, which authenticate() read from the database. A `role` field
 * in the body, query or headers is structurally incapable of reaching here.
 *
 *   router.patch('/:id/role', authenticate, authorize(PERMISSIONS.USER_UPDATE_ROLE), ...)
 */
export const authorize = (...required) => (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());

  const missing = required.filter((permission) => !can(req.user.role, permission));

  if (missing.length > 0) {
    return next(
      ApiError.forbidden(
        `The ${req.user.role} role cannot perform this action.`,
        { required, held: ROLE_PERMISSIONS[req.user.role] ?? [] },
      ),
    );
  }
  return next();
};

/** Passes when the caller holds at least one of the listed permissions. */
export const authorizeAny = (...options) => (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (canAny(req.user.role, options)) return next();
  return next(
    ApiError.forbidden(`The ${req.user.role} role cannot perform this action.`, {
      requiredAnyOf: options,
    }),
  );
};

/**
 * Layered ownership: broad permission wins outright, otherwise the caller needs
 * the narrow permission AND must own the row. Used so a Viewer can only ever act
 * on its own resources even though it is authenticated correctly.
 *
 * Returns 404 rather than 403 when a caller lacks the `:any` permission, so the
 * API never confirms that someone else's resource exists.
 */
export const requireOwnershipOr = ({ anyPermission, ownPermission, loadOwnerId }) =>
  async (req, _res, next) => {
    try {
      if (!req.user) throw ApiError.unauthorized();

      const hasBroad = can(req.user.role, anyPermission);
      const hasNarrow = can(req.user.role, ownPermission);
      if (!hasBroad && !hasNarrow) {
        throw ApiError.forbidden(`The ${req.user.role} role cannot perform this action.`);
      }

      const ownerId = await loadOwnerId(req);
      if (ownerId === null || ownerId === undefined) throw ApiError.notFound();

      if (hasBroad) return next();
      if (ownerId === req.user.id) return next();

      // Narrow permission only, someone else's row: do not leak its existence.
      throw ApiError.notFound();
    } catch (error) {
      next(error);
    }
  };
