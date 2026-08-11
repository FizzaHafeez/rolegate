import './helpers/env.js';
import assert from 'node:assert/strict';
import test, { before, after, describe } from 'node:test';
import { startTestServer, accounts } from './helpers/harness.js';

/**
 * Kept in its own file because tripping a limiter poisons the counter for every
 * other test that shares the process. Node's test runner gives each file its own
 * process, so the damage stays here.
 */
let app;

before(async () => {
  app = await startTestServer();
});

after(async () => {
  await app.close();
});

describe('rate limiting', () => {
  test('repeated failed logins are cut off with 429', async () => {
    const agent = app.api();
    const statuses = [];

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await agent.post('/api/auth/login', {
        email: accounts.admin.email,
        password: `WrongPassword${attempt}`,
      });
      statuses.push(response.status);
    }

    assert.ok(statuses.includes(401), 'early attempts are ordinary failures');
    assert.equal(statuses.at(-1), 429, 'the brute-force brake engages');

    const limited = await agent.post('/api/auth/login', accounts.admin);
    assert.equal(limited.status, 429, 'even the correct password waits out the window');
    assert.equal(limited.body.error.code, 'RATE_LIMITED');
  });

  test('the limiter answers in the API error shape, not HTML', async () => {
    const response = await app.api().post('/api/auth/login', {
      email: accounts.admin.email,
      password: 'StillWrong1',
    });

    assert.equal(response.status, 429);
    assert.ok(response.headers.get('content-type').includes('application/json'));
  });
});
