import './helpers/env.js';
import assert from 'node:assert/strict';
import test, { before, after, describe } from 'node:test';
import { startTestServer, accounts, findUserId } from './helpers/harness.js';

let app;
let admin;

before(async () => {
  app = await startTestServer();
  admin = await app.signIn(accounts.admin);
});

after(async () => {
  await app.close();
});

describe('the user table', () => {
  test('pages at the database level and reports honest totals', async () => {
    const first = await admin.get('/api/users?page=1&pageSize=6&sortBy=email&sortDir=asc');
    const second = await admin.get('/api/users?page=2&pageSize=6&sortBy=email&sortDir=asc');

    assert.equal(first.body.data.length, 6);
    assert.equal(first.body.pagination.total, 15);
    assert.equal(first.body.pagination.totalPages, 3);
    assert.equal(first.body.pagination.hasPrev, false);
    assert.equal(second.body.pagination.hasPrev, true);

    const overlap = first.body.data.filter((user) =>
      second.body.data.some((other) => other.id === user.id));
    assert.equal(overlap.length, 0, 'pages must not repeat rows');
  });

  test('searches across name and email', async () => {
    const byName = await admin.get('/api/users?search=Amara');
    assert.equal(byName.body.pagination.total, 1);
    assert.equal(byName.body.data[0].name, 'Amara Okonjo');

    const byEmail = await admin.get('/api/users?search=petra.lindqvist');
    assert.equal(byEmail.body.pagination.total, 1);

    const caseInsensitive = await admin.get('/api/users?search=aMaRa');
    assert.equal(caseInsensitive.body.pagination.total, 1);
  });

  test('filters by role and by status', async () => {
    const admins = await admin.get('/api/users?role=ADMIN');
    assert.ok(admins.body.data.every((user) => user.role === 'ADMIN'));

    const inactive = await admin.get('/api/users?status=INACTIVE');
    assert.ok(inactive.body.data.every((user) => user.status === 'INACTIVE'));
    assert.equal(inactive.body.pagination.total, 3);
  });

  test('sorts on allow-listed columns only', async () => {
    const sorted = await admin.get('/api/users?sortBy=name&sortDir=asc&pageSize=100');
    const names = sorted.body.data.map((user) => user.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));

    const injected = await admin.get('/api/users?sortBy=passwordHash&sortDir=asc');
    assert.equal(injected.status, 400, 'an arbitrary column name must never reach the query');
  });

  test('rejects an absurd page size instead of trying to serve it', async () => {
    assert.equal((await admin.get('/api/users?pageSize=100000')).status, 400);
    assert.equal((await admin.get('/api/users?page=0')).status, 400);
  });

  test('reports workforce totals for the dashboard header', async () => {
    const stats = await admin.get('/api/users/stats');
    assert.equal(stats.status, 200);
    assert.equal(stats.body.total, 15);
    assert.equal(stats.body.byRole.ADMIN + stats.body.byRole.EDITOR + stats.body.byRole.VIEWER, 15);
  });
});

describe('changing a role', () => {
  test('promotes a Viewer and returns the updated record', async () => {
    const id = await findUserId(accounts.spareViewer.email);
    const response = await admin.patch(`/api/users/${id}/role`, { role: 'EDITOR' });

    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'EDITOR');
    assert.equal(response.body.user.id, id);
  });

  test('is idempotent — repeating the call returns the same record', async () => {
    const id = await findUserId(accounts.spareViewer.email);
    const again = await admin.patch(`/api/users/${id}/role`, { role: 'EDITOR' });

    assert.equal(again.status, 200);
    assert.equal(again.body.user.role, 'EDITOR');
  });

  test('rejects a role that is not in the enum', async () => {
    const id = await findUserId(accounts.spareViewer.email);
    assert.equal((await admin.patch(`/api/users/${id}/role`, { role: 'SUPERADMIN' })).status, 400);
    assert.equal((await admin.patch(`/api/users/${id}/role`, { role: 'admin' })).status, 400);
    assert.equal((await admin.patch(`/api/users/${id}/role`, {})).status, 400);
  });

  test('rejects extra fields smuggled alongside the role', async () => {
    const id = await findUserId(accounts.spareViewer.email);
    const response = await admin.patch(`/api/users/${id}/role`, {
      role: 'VIEWER',
      status: 'INACTIVE',
      tokenVersion: 0,
    });
    assert.equal(response.status, 400);
  });

  test('an Admin cannot change their own role', async () => {
    const id = await findUserId(accounts.admin.email);
    const response = await admin.patch(`/api/users/${id}/role`, { role: 'VIEWER' });

    assert.equal(response.status, 409);
    assert.match(response.body.error.message, /your own role/i);
  });

  test('the organisation can never be left without an admin', async () => {
    // Two active admins are seeded. Demoting the other one is allowed…
    const otherAdminId = await findUserId(accounts.secondAdmin.email);
    assert.equal((await admin.patch(`/api/users/${otherAdminId}/role`, { role: 'VIEWER' })).status, 200);

    // …and now that this admin is the last one, every route to zero is closed.
    const selfId = await findUserId(accounts.admin.email);
    assert.equal((await admin.patch(`/api/users/${selfId}/role`, { role: 'EDITOR' })).status, 409);
    assert.equal((await admin.patch(`/api/users/${selfId}/status`, { status: 'INACTIVE' })).status, 409);
    assert.equal((await admin.delete(`/api/users/${selfId}`)).status, 409);

    const stillAdmin = await admin.get('/api/auth/me');
    assert.equal(stillAdmin.body.user.role, 'ADMIN');
  });
});

describe('a role change takes effect on the demoted session immediately', () => {
  test('a promoted user gains access without waiting for token expiry', async () => {
    const target = accounts.inactiveViewer; // reactivated below
    const id = await findUserId(target.email);
    await admin.patch(`/api/users/${id}/status`, { status: 'ACTIVE' });

    const session = await app.signIn(target);
    assert.equal((await session.get('/api/users')).status, 403);

    await admin.patch(`/api/users/${id}/role`, { role: 'ADMIN' });

    // The old access token is invalidated by the role change, so the user signs
    // in again — and now holds the admin view.
    assert.equal((await session.get('/api/users')).status, 401);
    const fresh = await app.signIn(target);
    assert.equal((await fresh.get('/api/users')).status, 200);
  });

  test('a demoted user loses access on their very next request', async () => {
    const id = await findUserId(accounts.inactiveViewer.email);
    const session = await app.signIn(accounts.inactiveViewer);
    assert.equal((await session.get('/api/users')).status, 200);

    await admin.patch(`/api/users/${id}/role`, { role: 'VIEWER' });

    const afterDemotion = await session.get('/api/users');
    assert.equal(afterDemotion.status, 401, 'the live session must not survive a demotion');
  });
});

describe('deactivating an account', () => {
  test('blocks the existing session and any new sign-in', async () => {
    const id = await findUserId(accounts.spareViewer.email);
    const session = await app.signIn({ ...accounts.spareViewer });
    assert.equal((await session.get('/api/auth/me')).status, 200);

    const toggled = await admin.patch(`/api/users/${id}/status`, { status: 'INACTIVE' });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.body.user.status, 'INACTIVE');

    assert.equal((await session.get('/api/auth/me')).status, 401, 'the live session is cut off');

    const retry = await app.api().login(accounts.spareViewer);
    assert.equal(retry.status, 403);
    assert.equal(retry.body.error.code, 'ACCOUNT_INACTIVE');
  });

  test('reactivating restores access', async () => {
    const id = await findUserId(accounts.spareViewer.email);
    assert.equal((await admin.patch(`/api/users/${id}/status`, { status: 'ACTIVE' })).status, 200);

    const session = await app.signIn(accounts.spareViewer);
    assert.equal((await session.get('/api/auth/me')).status, 200);
  });
});

describe('the audit trail', () => {
  test('records who changed what', async () => {
    const log = await admin.get('/api/users/audit?pageSize=50');
    assert.equal(log.status, 200);

    const roleChanges = log.body.data.filter((entry) => entry.action === 'ROLE_CHANGED');
    assert.ok(roleChanges.length > 0);
    assert.equal(roleChanges[0].actor.email, accounts.admin.email);
    assert.ok(roleChanges[0].detail.from && roleChanges[0].detail.to);
  });
});
