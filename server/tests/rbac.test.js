import './helpers/env.js';
import assert from 'node:assert/strict';
import test, { before, after, describe } from 'node:test';
import { startTestServer, accounts, findUserId } from './helpers/harness.js';

/**
 * The assignment's central claim: an Editor who calls an admin endpoint directly,
 * with the browser and its disabled buttons out of the picture entirely, is
 * refused by the server.
 *
 * Every agent in this file is a plain HTTP client with no Origin header — the
 * same thing curl or Postman is. Nothing here can be satisfied by hiding a
 * button.
 */
let app;
let admin;
let editor;
let viewer;
let anonymous;
let viewerId;
let editorId;

before(async () => {
  app = await startTestServer();
  admin = await app.signIn(accounts.admin);
  editor = await app.signIn(accounts.editor);
  viewer = await app.signIn(accounts.viewer);
  anonymous = app.api('anonymous');
  viewerId = await findUserId(accounts.viewer.email);
  editorId = await findUserId(accounts.editor.email);
});

after(async () => {
  await app.close();
});

describe('the admin user list', () => {
  test('an Admin can read it', async () => {
    const response = await admin.get('/api/users?page=1&pageSize=5');
    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 5);
    assert.equal(response.body.pagination.total, 15);
  });

  test('an Editor is refused with 403', async () => {
    const response = await editor.get('/api/users');
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'FORBIDDEN');
  });

  test('a Viewer is refused with 403', async () => {
    const response = await viewer.get('/api/users');
    assert.equal(response.status, 403);
  });

  test('an anonymous caller is refused with 401, not 403', async () => {
    const response = await anonymous.get('/api/users');
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'UNAUTHENTICATED');
  });

  test('it never returns password hashes or token versions', async () => {
    const response = await admin.get('/api/users?pageSize=100');
    for (const user of response.body.data) {
      assert.ok(!('passwordHash' in user), 'passwordHash leaked');
      assert.ok(!('tokenVersion' in user), 'tokenVersion leaked');
    }
  });
});

describe('role management endpoints', () => {
  test('an Editor calling the role-change endpoint directly gets 403', async () => {
    const response = await editor.patch(`/api/users/${viewerId}/role`, { role: 'ADMIN' });
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'FORBIDDEN');
  });

  test('a Viewer calling the role-change endpoint directly gets 403', async () => {
    const response = await viewer.patch(`/api/users/${editorId}/role`, { role: 'VIEWER' });
    assert.equal(response.status, 403);
  });

  test('an Editor cannot promote themselves', async () => {
    const response = await editor.patch(`/api/users/${editorId}/role`, { role: 'ADMIN' });
    assert.equal(response.status, 403);

    const check = await editor.get('/api/auth/me');
    assert.equal(check.body.user.role, 'EDITOR');
  });

  test('an Editor calling the status-toggle endpoint directly gets 403', async () => {
    const response = await editor.patch(`/api/users/${viewerId}/status`, { status: 'INACTIVE' });
    assert.equal(response.status, 403);
  });

  test('an Editor calling the delete endpoint directly gets 403', async () => {
    const response = await editor.delete(`/api/users/${viewerId}`);
    assert.equal(response.status, 403);
  });

  test('an anonymous caller gets 401 before any role reasoning happens', async () => {
    const response = await anonymous.patch(`/api/users/${viewerId}/role`, { role: 'ADMIN' });
    assert.equal(response.status, 401);
  });

  test('the audit log is Admin-only', async () => {
    assert.equal((await editor.get('/api/users/audit')).status, 403);
    assert.equal((await viewer.get('/api/users/audit')).status, 403);
    assert.equal((await admin.get('/api/users/audit')).status, 200);
  });
});

describe('self-service endpoints cannot be used to escalate', () => {
  test('a role field in the profile update is rejected, not silently ignored', async () => {
    const response = await viewer.patch('/api/auth/me', { name: 'Lena V', role: 'ADMIN' });
    assert.equal(response.status, 400);

    const check = await viewer.get('/api/auth/me');
    assert.equal(check.body.user.role, 'VIEWER');
    assert.equal(check.body.user.name, 'Lena Vasquez', 'the whole payload was rejected');
  });

  test('a status field in the profile update is rejected', async () => {
    const response = await viewer.patch('/api/auth/me', { status: 'ACTIVE', tokenVersion: 99 });
    assert.equal(response.status, 400);
  });

  test('a legitimate profile update still works', async () => {
    const response = await viewer.patch('/api/auth/me', { name: 'Lena Vasquez-Ortiz' });
    assert.equal(response.status, 200);
    assert.equal(response.body.user.name, 'Lena Vasquez-Ortiz');
    assert.equal(response.body.user.role, 'VIEWER');
  });
});

describe('ownership is checked on top of role', () => {
  test('a Viewer sees only their own documents', async () => {
    const response = await viewer.get('/api/documents');
    assert.equal(response.status, 200);
    assert.equal(response.body.scope, 'own');
    assert.ok(response.body.data.length > 0);
    for (const document of response.body.data) {
      assert.equal(document.owner.email, accounts.viewer.email);
    }
  });

  test('an Editor sees the whole workspace', async () => {
    const response = await editor.get('/api/documents');
    assert.equal(response.status, 200);
    assert.equal(response.body.scope, 'all');
    assert.ok(response.body.data.length > response.body.data.filter((d) => d.owner.email === accounts.editor.email).length);
  });

  test("a Viewer fetching someone else's document gets 404, not 403", async () => {
    const all = await editor.get('/api/documents?pageSize=50');
    const foreign = all.body.data.find((document) => document.owner.email !== accounts.viewer.email);

    const response = await viewer.get(`/api/documents/${foreign.id}`);
    assert.equal(response.status, 404, 'a 403 would confirm the document exists');
  });

  test('a Viewer can read their own document', async () => {
    const own = await viewer.get('/api/documents');
    const response = await viewer.get(`/api/documents/${own.body.data[0].id}`);
    assert.equal(response.status, 200);
  });

  test('a Viewer cannot create documents', async () => {
    const response = await viewer.post('/api/documents', { title: 'Nope', body: 'Should not exist.' });
    assert.equal(response.status, 403);
  });

  test('an Editor can create a document and owns it', async () => {
    const response = await editor.post('/api/documents', {
      title: 'Editor draft',
      body: 'Written during the test run.',
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.document.owner.email, accounts.editor.email);
  });

  test('an Editor cannot edit a document owned by someone else', async () => {
    const all = await editor.get('/api/documents?pageSize=50');
    const foreign = all.body.data.find((document) => document.owner.email !== accounts.editor.email);

    const response = await editor.patch(`/api/documents/${foreign.id}`, { title: 'Hijacked' });
    assert.equal(response.status, 404);
  });

  test('an Admin can edit any document', async () => {
    const all = await admin.get('/api/documents?pageSize=50');
    const foreign = all.body.data.find((document) => document.owner.email !== accounts.admin.email);

    const response = await admin.patch(`/api/documents/${foreign.id}`, { title: 'Reviewed by admin' });
    assert.equal(response.status, 200);
    assert.equal(response.body.document.title, 'Reviewed by admin');
  });
});

describe('the ownership check cannot be skipped by asking for a bad id', () => {
  test('a non-uuid id is rejected before any lookup', async () => {
    const response = await viewer.get('/api/documents/not-a-uuid');
    assert.equal(response.status, 400);
  });

  test('an unknown but well-formed id is 404 for everyone', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    assert.equal((await viewer.get(`/api/documents/${id}`)).status, 404);
    assert.equal((await admin.get(`/api/documents/${id}`)).status, 404);
  });
});
