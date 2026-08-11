import './helpers/env.js';
import assert from 'node:assert/strict';
import test, { before, after, describe } from 'node:test';
import { startTestServer, accounts } from './helpers/harness.js';

let app;

before(async () => {
  app = await startTestServer();
});

after(async () => {
  await app.close();
});

describe('registration', () => {
  test('a new account is created at the lowest role', async () => {
    const agent = app.api();
    const response = await agent.post('/api/auth/register', {
      name: 'Priya Raman',
      email: 'priya.raman@example.com',
      password: 'CorrectHorse9',
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'VIEWER');
    assert.equal(response.body.user.status, 'ACTIVE');
    assert.ok(!('passwordHash' in response.body.user));
  });

  test('a client-supplied role is rejected outright', async () => {
    const response = await app.api().post('/api/auth/register', {
      name: 'Mallory Kite',
      email: 'mallory.kite@example.com',
      password: 'CorrectHorse9',
      role: 'ADMIN',
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'BAD_REQUEST');

    // And no account was created under the smuggled role.
    const admin = await app.signIn(accounts.admin);
    const search = await admin.get('/api/users?search=mallory');
    assert.equal(search.body.pagination.total, 0);
  });

  test('a duplicate email is a conflict', async () => {
    const response = await app.api().post('/api/auth/register', {
      name: 'Someone Else',
      email: accounts.editor.email,
      password: 'CorrectHorse9',
    });
    assert.equal(response.status, 409);
  });

  test('a weak password is rejected with a usable message', async () => {
    const response = await app.api().post('/api/auth/register', {
      name: 'Weak Pass',
      email: 'weak.pass@example.com',
      password: 'password',
    });

    assert.equal(response.status, 400);
    assert.ok(response.body.error.details.body.length > 0);
  });
});

describe('login', () => {
  test('valid credentials return the user and its permission list', async () => {
    const agent = app.api();
    const response = await agent.login(accounts.admin);

    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'ADMIN');
    assert.ok(Array.isArray(response.body.user.permissions));
    assert.ok(response.body.user.permissions.includes('user:update:role'));
    assert.ok(!('passwordHash' in response.body.user));
    assert.ok(!('tokenVersion' in response.body.user));
  });

  test('a wrong password is 401 with no hint about which half was wrong', async () => {
    const wrongPassword = await app.api().login({
      email: accounts.admin.email,
      password: 'NotThePassword1',
    });
    const unknownEmail = await app.api().login({
      email: 'nobody@example.com',
      password: 'NotThePassword1',
    });

    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.equal(wrongPassword.body.error.message, unknownEmail.body.error.message);
  });

  test('a deactivated account cannot start a session', async () => {
    const response = await app.api().login(accounts.inactiveViewer);
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'ACCOUNT_INACTIVE');
  });
});

describe('session cookies', () => {
  test('the session is issued as httpOnly cookies with sameSite set', async () => {
    const agent = app.api();
    const response = await agent.login(accounts.viewer);
    const cookies = response.headers.getSetCookie();

    const access = cookies.find((line) => line.startsWith('rg_access='));
    const refresh = cookies.find((line) => line.startsWith('rg_refresh='));
    const csrf = cookies.find((line) => line.startsWith('rg_csrf='));

    assert.ok(access.includes('HttpOnly'), 'access token must not be readable by script');
    assert.ok(refresh.includes('HttpOnly'), 'refresh token must not be readable by script');
    assert.ok(/SameSite=/i.test(access));
    assert.ok(!csrf.includes('HttpOnly'), 'the CSRF token is the one cookie the SPA must read');
    assert.ok(refresh.includes('Path=/api/auth'), 'refresh token is scoped to the auth routes');
  });

  test('the access token carries no role claim', async () => {
    const agent = await app.signIn(accounts.admin);
    const [, payload] = agent.cookies.get('rg_access').split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());

    assert.ok(!('role' in claims), 'role must be read from the database, never from the token');
    assert.ok('sub' in claims && 'tv' in claims);
  });

  test('a protected route without a session is 401', async () => {
    assert.equal((await app.api().get('/api/auth/me')).status, 401);
  });

  test('a tampered token is rejected', async () => {
    const agent = await app.signIn(accounts.viewer);
    const [header, payload] = agent.cookies.get('rg_access').split('.');
    agent.cookies.set('rg_access', `${header}.${payload}.forged-signature`);

    const response = await agent.get('/api/auth/me');
    assert.equal(response.status, 401);
  });
});

describe('logout and refresh', () => {
  test('logout revokes the session server-side', async () => {
    const agent = await app.signIn(accounts.viewer);
    assert.equal((await agent.get('/api/auth/me')).status, 200);

    const staleRefresh = agent.cookies.get('rg_refresh');
    assert.equal((await agent.post('/api/auth/logout')).status, 200);
    assert.equal((await agent.get('/api/auth/me')).status, 401);

    // The revoked refresh token cannot mint a new session either.
    const replay = app.api();
    replay.cookies.set('rg_refresh', staleRefresh);
    assert.equal((await replay.post('/api/auth/refresh')).status, 401);
  });

  test('refreshing rotates the token and kills the old one', async () => {
    const agent = await app.signIn(accounts.editor);
    const first = agent.cookies.get('rg_refresh');

    const refreshed = await agent.post('/api/auth/refresh');
    assert.equal(refreshed.status, 200);
    assert.notEqual(agent.cookies.get('rg_refresh'), first);
    assert.equal((await agent.get('/api/auth/me')).status, 200);

    const replay = app.api();
    replay.cookies.set('rg_refresh', first);
    assert.equal((await replay.post('/api/auth/refresh')).status, 401, 'a replayed token must be dead');
  });
});

describe('the published permission matrix', () => {
  test('matches what the server actually grants', async () => {
    const matrix = await app.api().get('/api/auth/matrix');
    assert.equal(matrix.status, 200);

    const session = await app.signIn(accounts.editor);
    const me = await session.get('/api/auth/me');

    const granted = Object.entries(matrix.body.grants.EDITOR)
      .filter(([, allowed]) => allowed)
      .map(([permission]) => permission)
      .sort();

    assert.deepEqual([...me.body.user.permissions].sort(), granted);
  });
});
