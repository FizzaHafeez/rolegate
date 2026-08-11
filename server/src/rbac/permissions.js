/**
 * RoleGate — the permission matrix.
 *
 * This file is the ONLY place a role is mapped to what it may do. Routes never
 * compare role strings themselves; they declare the permission they require and
 * the shared `authorize` middleware answers the question from this table.
 *
 * Naming: <resource>:<action>[:<scope>]  where scope is `own` or `any`.
 * A permission ending in `:own` also requires an ownership check at the service
 * layer — the middleware proves the role, the service proves the row belongs to
 * the requester. Both layers must pass.
 */

export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  EDITOR: 'EDITOR',
  VIEWER: 'VIEWER',
});

export const ROLE_LIST = Object.freeze(Object.values(ROLES));

export const ACCOUNT_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
});

export const PERMISSIONS = Object.freeze({
  PROFILE_READ_SELF: 'profile:read:self',
  PROFILE_UPDATE_SELF: 'profile:update:self',

  DOCUMENT_CREATE: 'document:create',
  DOCUMENT_READ_OWN: 'document:read:own',
  DOCUMENT_READ_ANY: 'document:read:any',
  DOCUMENT_UPDATE_OWN: 'document:update:own',
  DOCUMENT_UPDATE_ANY: 'document:update:any',
  DOCUMENT_DELETE_OWN: 'document:delete:own',
  DOCUMENT_DELETE_ANY: 'document:delete:any',

  USER_READ_ANY: 'user:read:any',
  USER_UPDATE_ROLE: 'user:update:role',
  USER_UPDATE_STATUS: 'user:update:status',
  USER_DELETE: 'user:delete',
  AUDIT_READ: 'audit:read',
});

const P = PERMISSIONS;

/** Viewer: can see and edit only its own things. Read-only on the workspace. */
const VIEWER_PERMISSIONS = [
  P.PROFILE_READ_SELF,
  P.PROFILE_UPDATE_SELF,
  P.DOCUMENT_READ_OWN,
];

/** Editor: everything a Viewer can do, plus authoring. No user management. */
const EDITOR_PERMISSIONS = [
  ...VIEWER_PERMISSIONS,
  P.DOCUMENT_CREATE,
  P.DOCUMENT_READ_ANY,
  P.DOCUMENT_UPDATE_OWN,
  P.DOCUMENT_DELETE_OWN,
];

/** Admin: everything an Editor can do, plus the workforce controls. */
const ADMIN_PERMISSIONS = [
  ...EDITOR_PERMISSIONS,
  P.DOCUMENT_UPDATE_ANY,
  P.DOCUMENT_DELETE_ANY,
  P.USER_READ_ANY,
  P.USER_UPDATE_ROLE,
  P.USER_UPDATE_STATUS,
  P.USER_DELETE,
  P.AUDIT_READ,
];

export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.VIEWER]: Object.freeze([...new Set(VIEWER_PERMISSIONS)]),
  [ROLES.EDITOR]: Object.freeze([...new Set(EDITOR_PERMISSIONS)]),
  [ROLES.ADMIN]: Object.freeze([...new Set(ADMIN_PERMISSIONS)]),
});

/** The role a brand-new registration always receives. Never client-supplied. */
export const DEFAULT_ROLE = ROLES.VIEWER;

/**
 * Answer: may this role perform this permission?
 * Unknown roles and unknown permissions both return false (deny by default).
 */
export function can(role, permission) {
  const grants = ROLE_PERMISSIONS[role];
  if (!grants) return false;
  return grants.includes(permission);
}

/** True if the role holds at least one of the listed permissions. */
export function canAny(role, permissions) {
  return permissions.some((permission) => can(role, permission));
}

/** Serialisable matrix for the README generator and the UI's matrix view. */
export function permissionMatrix() {
  const allPermissions = Object.values(PERMISSIONS);
  return {
    roles: ROLE_LIST,
    permissions: allPermissions,
    grants: Object.fromEntries(
      ROLE_LIST.map((role) => [
        role,
        Object.fromEntries(allPermissions.map((p) => [p, can(role, p)])),
      ]),
    ),
  };
}
