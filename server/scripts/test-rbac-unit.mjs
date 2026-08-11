#!/usr/bin/env node
/**
 * Unit tests for the authorization layer itself — no database, no HTTP.
 *
 * verify-rbac.mjs proves the deployed system behaves correctly end to end.
 * This file proves the decision function is correct in isolation, so a
 * regression in the matrix is caught before anything is deployed.
 *
 *   npm run test:rbac
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { can, canAny, ROLES, PERMISSIONS, ROLE_PERMISSIONS, DEFAULT_ROLE, permissionMatrix }
  from '../src/rbac/permissions.js';
import { authorize, authorizeAny, requireOwnershipOr } from '../src/middleware/authorize.js';

const P = PERMISSIONS;

const run = (middleware, req) =>
  new Promise((resolve) => middleware(req, {}, (error) => resolve(error ?? null)));

const asUser = (role, id = 'user-1') => ({ user: { id, role }, body: {}, params: {}, query: {} });

test('deny by default', () => {
  assert.equal(can(undefined, P.USER_READ_ANY), false);
  assert.equal(can('SUPERADMIN', P.USER_READ_ANY), false);
  assert.equal(can(ROLES.ADMIN, 'user:invent:permission'), false);
});

test('new accounts start at the lowest role', () => {
  assert.equal(DEFAULT_ROLE, ROLES.VIEWER);
});

test('roles are strictly nested — every Viewer grant is held by Editor and Admin', () => {
  for (const grant of ROLE_PERMISSIONS[ROLES.VIEWER]) {
    assert.ok(can(ROLES.EDITOR, grant), `Editor missing ${grant}`);
    assert.ok(can(ROLES.ADMIN, grant), `Admin missing ${grant}`);
  }
  for (const grant of ROLE_PERMISSIONS[ROLES.EDITOR]) {
    assert.ok(can(ROLES.ADMIN, grant), `Admin missing ${grant}`);
  }
});

test('only Admin holds any user-management permission', () => {
  const management = [P.USER_READ_ANY, P.USER_UPDATE_ROLE, P.USER_UPDATE_STATUS, P.USER_DELETE, P.AUDIT_READ];
  for (const permission of management) {
    assert.ok(can(ROLES.ADMIN, permission), `Admin should hold ${permission}`);
    assert.equal(can(ROLES.EDITOR, permission), false, `Editor must not hold ${permission}`);
    assert.equal(can(ROLES.VIEWER, permission), false, `Viewer must not hold ${permission}`);
  }
});

test('Viewer cannot write anything in the workspace', () => {
  const writes = [P.DOCUMENT_CREATE, P.DOCUMENT_UPDATE_OWN, P.DOCUMENT_UPDATE_ANY, P.DOCUMENT_DELETE_ANY];
  for (const permission of writes) {
    assert.equal(can(ROLES.VIEWER, permission), false, `Viewer must not hold ${permission}`);
  }
});

test('Editor is scoped to its own documents', () => {
  assert.ok(can(ROLES.EDITOR, P.DOCUMENT_UPDATE_OWN));
  assert.equal(can(ROLES.EDITOR, P.DOCUMENT_UPDATE_ANY), false);
  assert.equal(can(ROLES.EDITOR, P.DOCUMENT_DELETE_ANY), false);
});

test('canAny needs only one match', () => {
  assert.ok(canAny(ROLES.VIEWER, [P.USER_DELETE, P.DOCUMENT_READ_OWN]));
  assert.equal(canAny(ROLES.VIEWER, [P.USER_DELETE, P.DOCUMENT_UPDATE_ANY]), false);
});

test('authorize middleware returns 403 for a role without the permission', async () => {
  const error = await run(authorize(P.USER_UPDATE_ROLE), asUser(ROLES.EDITOR));
  assert.equal(error?.status, 403);
  assert.equal(error?.code, 'FORBIDDEN');
});

test('authorize middleware passes for a role that holds it', async () => {
  assert.equal(await run(authorize(P.USER_UPDATE_ROLE), asUser(ROLES.ADMIN)), null);
});

test('authorize returns 401 when nobody is authenticated', async () => {
  const error = await run(authorize(P.PROFILE_READ_SELF), { body: {} });
  assert.equal(error?.status, 401);
});

test('a role claimed in the request body is ignored entirely', async () => {
  const req = asUser(ROLES.VIEWER);
  req.body = { role: 'ADMIN' };
  req.query = { role: 'ADMIN' };
  req.headers = { 'x-role': 'ADMIN' };
  const error = await run(authorize(P.USER_UPDATE_ROLE), req);
  assert.equal(error?.status, 403, 'client-supplied role must not grant anything');
});

test('authorize requires ALL listed permissions, not just one', async () => {
  const error = await run(authorize(P.DOCUMENT_READ_OWN, P.USER_DELETE), asUser(ROLES.EDITOR));
  assert.equal(error?.status, 403);
});

test('authorizeAny accepts a partial match', async () => {
  const middleware = authorizeAny(P.DOCUMENT_READ_ANY, P.DOCUMENT_READ_OWN);
  assert.equal(await run(middleware, asUser(ROLES.VIEWER)), null);
});

test('ownership: broad permission reaches another user\'s row', async () => {
  const middleware = requireOwnershipOr({
    anyPermission: P.DOCUMENT_UPDATE_ANY,
    ownPermission: P.DOCUMENT_UPDATE_OWN,
    loadOwnerId: async () => 'someone-else',
  });
  assert.equal(await run(middleware, asUser(ROLES.ADMIN)), null);
});

test('ownership: narrow permission reaches only its own row', async () => {
  const middleware = requireOwnershipOr({
    anyPermission: P.DOCUMENT_UPDATE_ANY,
    ownPermission: P.DOCUMENT_UPDATE_OWN,
    loadOwnerId: async () => 'editor-1',
  });
  assert.equal(await run(middleware, asUser(ROLES.EDITOR, 'editor-1')), null);
});

test('ownership: someone else\'s row returns 404, not 403, so existence does not leak', async () => {
  const middleware = requireOwnershipOr({
    anyPermission: P.DOCUMENT_UPDATE_ANY,
    ownPermission: P.DOCUMENT_UPDATE_OWN,
    loadOwnerId: async () => 'someone-else',
  });
  const error = await run(middleware, asUser(ROLES.EDITOR, 'editor-1'));
  assert.equal(error?.status, 404);
});

test('ownership: a role with neither permission is refused outright', async () => {
  const middleware = requireOwnershipOr({
    anyPermission: P.DOCUMENT_UPDATE_ANY,
    ownPermission: P.DOCUMENT_UPDATE_OWN,
    loadOwnerId: async () => 'viewer-1',
  });
  const error = await run(middleware, asUser(ROLES.VIEWER, 'viewer-1'));
  assert.equal(error?.status, 403);
});

test('ownership: a missing row is 404 before any role reasoning', async () => {
  const middleware = requireOwnershipOr({
    anyPermission: P.DOCUMENT_READ_ANY,
    ownPermission: P.DOCUMENT_READ_OWN,
    loadOwnerId: async () => null,
  });
  const error = await run(middleware, asUser(ROLES.ADMIN));
  assert.equal(error?.status, 404);
});

test('the published matrix matches the enforced matrix exactly', () => {
  const matrix = permissionMatrix();
  for (const role of matrix.roles) {
    for (const permission of matrix.permissions) {
      assert.equal(matrix.grants[role][permission], can(role, permission));
    }
  }
});
