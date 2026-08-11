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

describe('response headers', () => {
  test('helmet is applied and the stack is not advertised', async () => {
    const response = await app.api().get('/api/health');

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  });
});

describe('CSRF double-submit', () => {
  test('a browser request without the echoed token is refused', async () => {
    const browser = app.browser();
    await browser.login(accounts.admin);

    const id = await findUserId(accounts.viewer.email);
    const response = await browser.patch(
      `/api/users/${id}/role`,
      { role: 'EDITOR' },
      { 'x-csrf-token': '' },
    );

    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'CSRF_FAILED');
  });

  test('a browser request with a forged token is refused', async () => {
    const browser = app.browser();
    await browser.login(accounts.admin);

    const id = await findUserId(accounts.viewer.email);
    const response = await browser.patch(
      `/api/users/${id}/role`,
      { role: 'EDITOR' },
      { 'x-csrf-token': 'not-the-cookie-value' },
    );

    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'CSRF_FAILED');
  });

  test('a browser request that echoes the cookie is allowed through', async () => {
    const browser = app.browser();
    await browser.login(accounts.admin);

    const id = await findUserId(accounts.viewer.email);
    const response = await browser.patch(`/api/users/${id}/role`, { role: 'VIEWER' });

    assert.equal(response.status, 200);
  });
});

describe('origin allow-list', () => {
  test('a state-changing request from an unknown site is refused', async () => {
    const attacker = app.api();
    await attacker.login(accounts.admin);
    const id = await findUserId(accounts.viewer.email);

    const response = await attacker.patch(`/api/users/${id}/role`, { role: 'ADMIN' }, {
      origin: 'https://evil.example',
    });

    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'ORIGIN_REJECTED');
  });

  test('a cross-site read is not given CORS headers', async () => {
    const response = await app.api().get('/api/health', { origin: 'https://evil.example' });
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  });
});

describe('input handling', () => {
  test('a SQL payload in the search box is data, not code', async () => {
    const response = await admin.get(
      `/api/users?search=${encodeURIComponent("'; DROP TABLE users; --")}`,
    );

    assert.equal(response.status, 200);
    assert.equal(response.body.pagination.total, 0);
    assert.equal((await admin.get('/api/users')).body.pagination.total, 15, 'the table is intact');
  });

  test('markup in a display name is neutralised before storage', async () => {
    const viewer = await app.signIn(accounts.viewer);
    const response = await viewer.patch('/api/auth/me', {
      name: 'Lena <script>alert(1)</script>',
    });

    assert.equal(response.status, 200);
    assert.ok(!response.body.user.name.includes('<'), 'tags must not survive into storage');
  });

  test('an unknown route is a clean 404, not a stack trace', async () => {
    const response = await app.api().get('/api/does-not-exist');
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, 'NOT_FOUND');
    assert.ok(!response.text.includes('at Object'));
  });

  test('a malformed body is a 400, not a crash', async () => {
    const response = await fetch(`${app.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email": ',
    });
    const parsed = await response.json();
    assert.equal(response.status, 400);
    assert.equal(parsed.error.code, 'MALFORMED_JSON');
  });

  test('an oversized body is rejected by the size limit', async () => {
    const response = await admin.post('/api/documents', {
      title: 'Huge',
      body: 'x'.repeat(200_000),
    });
    assert.equal(response.status, 413);
    assert.equal(response.body.error.code, 'PAYLOAD_TOO_LARGE');
  });
});

describe('error semantics', () => {
  test('401 means unknown, 403 means known and not allowed', async () => {
    const id = await findUserId(accounts.viewer.email);

    const anonymous = await app.api().patch(`/api/users/${id}/role`, { role: 'ADMIN' });
    assert.equal(anonymous.status, 401);

    const editor = await app.signIn(accounts.editor);
    const known = await editor.patch(`/api/users/${id}/role`, { role: 'ADMIN' });
    assert.equal(known.status, 403);
  });

  test('a 403 response never includes the record the caller asked for', async () => {
    const editor = await app.signIn(accounts.editor);
    const response = await editor.get('/api/users');

    assert.equal(response.status, 403);
    assert.ok(!('data' in (response.body ?? {})));
  });
});
