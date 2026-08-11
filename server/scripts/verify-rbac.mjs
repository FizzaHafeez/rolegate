#!/usr/bin/env node
/**
 * RoleGate — privilege escalation test harness.
 *
 * Runs entirely outside the browser, so the UI's route guards and disabled
 * buttons play no part. Every assertion here is a direct HTTP call against the
 * deployed API, which is the only way to prove the RBAC is real.
 *
 *   npm run verify:rbac
 *   API_URL=https://rolegate-api.onrender.com npm run verify:rbac
 */

const API = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const ACCOUNTS = {
  admin: {
    email: process.env.SEED_ADMIN_EMAIL ?? 'admin@rolegate.dev',
    password: process.env.SEED_ADMIN_PASSWORD ?? 'AdminPass123!',
  },
  editor: {
    email: process.env.SEED_EDITOR_EMAIL ?? 'editor@rolegate.dev',
    password: process.env.SEED_EDITOR_PASSWORD ?? 'EditorPass123!',
  },
  viewer: {
    email: process.env.SEED_VIEWER_EMAIL ?? 'viewer@rolegate.dev',
    password: process.env.SEED_VIEWER_PASSWORD ?? 'ViewerPass123!',
  },
};

const c = {
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

/** Minimal cookie jar so each persona keeps its own httpOnly session. */
class Jar {
  constructor() { this.cookies = new Map(); }
  absorb(response) {
    const raw = response.headers.getSetCookie?.() ?? [];
    for (const line of raw) {
      const [pair] = line.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      if (value === '' ) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  get(name) { return this.cookies.get(name); }
}

async function call(jar, method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const cookie = jar.header();
  if (cookie) headers.Cookie = cookie;
  const csrf = jar.get('rg_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const response = await fetch(`${API}${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  jar.absorb(response);

  let payload = null;
  try { payload = await response.json(); } catch { /* empty body */ }
  return { status: response.status, body: payload };
}

async function signIn(persona) {
  const jar = new Jar();
  await call(jar, 'GET', '/api/auth/csrf');
  const res = await call(jar, 'POST', '/api/auth/login', ACCOUNTS[persona]);
  if (res.status !== 200) {
    throw new Error(`Could not sign in as ${persona} (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return { jar, user: res.body.user };
}

let passed = 0;
let failed = 0;
const results = [];

async function expect(label, expectedStatus, run) {
  const expectedList = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
  try {
    const { status, body } = await run();
    const ok = expectedList.includes(status);
    ok ? passed++ : failed++;
    results.push({ label, expected: expectedList.join('/'), got: status, ok });
    console.log(
      `${ok ? c.green('  PASS') : c.red('  FAIL')}  ${label}  ${c.dim(`expected ${expectedList.join('/')}, got ${status}`)}`,
    );
    if (!ok) console.log(c.dim(`        ${JSON.stringify(body)}`));
  } catch (error) {
    failed++;
    results.push({ label, expected: expectedList.join('/'), got: 'ERROR', ok: false });
    console.log(`${c.red('  FAIL')}  ${label}  ${c.dim(String(error.message))}`);
  }
}

async function main() {
  console.log(c.bold(`\nRoleGate RBAC verification against ${API}\n`));

  const health = await fetch(`${API}/api/health`).catch(() => null);
  if (!health?.ok) {
    console.error(c.red(`API is not reachable at ${API}. Start it, or set API_URL.`));
    process.exit(1);
  }

  const admin = await signIn('admin');
  const editor = await signIn('editor');
  const viewer = await signIn('viewer');
  const anon = new Jar();
  await call(anon, 'GET', '/api/auth/csrf');

  // A throwaway target so no test mutates a demo account.
  const targetEmail = `probe.${Date.now()}@rolegate.dev`;
  await call(anon, 'POST', '/api/auth/register', {
    name: 'Escalation Probe',
    email: targetEmail,
    password: 'ProbePass123!',
  });
  const found = await call(admin.jar, 'GET', `/api/users?search=${encodeURIComponent(targetEmail)}`);
  const target = found.body?.data?.[0];
  if (!target) throw new Error('Could not create the probe account.');

  console.log(c.bold('\n1. Unauthenticated access'));
  await expect('GET /api/users with no session is 401', 401, () =>
    call(new Jar(), 'GET', '/api/users'));
  await expect('PATCH role with no session is 401', [401, 403], () =>
    call(anon, 'PATCH', `/api/users/${target.id}/role`, { role: 'ADMIN' }));
  await expect('GET /api/auth/me with no session is 401', 401, () =>
    call(new Jar(), 'GET', '/api/auth/me'));

  console.log(c.bold('\n2. Self-elevation at signup is impossible'));
  await expect('register with role: ADMIN in the body is rejected', 400, () =>
    call(anon, 'POST', '/api/auth/register', {
      name: 'Sneaky Signup',
      email: `sneaky.${Date.now()}@rolegate.dev`,
      password: 'SneakyPass123!',
      role: 'ADMIN',
    }));
  await expect('the probe account defaulted to VIEWER', 200, async () => {
    const res = await call(admin.jar, 'GET', `/api/users/${target.id}`);
    return { status: res.body?.user?.role === 'VIEWER' ? 200 : 500, body: res.body };
  });

  console.log(c.bold('\n3. Editor cannot reach admin-only endpoints'));
  await expect('Editor GET /api/users is 403', 403, () =>
    call(editor.jar, 'GET', '/api/users'));
  await expect('Editor PATCH /api/users/:id/role is 403', 403, () =>
    call(editor.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'ADMIN' }));
  await expect('Editor PATCH /api/users/:id/status is 403', 403, () =>
    call(editor.jar, 'PATCH', `/api/users/${target.id}/status`, { status: 'INACTIVE' }));
  await expect('Editor DELETE /api/users/:id is 403', 403, () =>
    call(editor.jar, 'DELETE', `/api/users/${target.id}`));
  await expect('Editor GET /api/users/audit is 403', 403, () =>
    call(editor.jar, 'GET', '/api/users/audit'));

  console.log(c.bold('\n4. Viewer cannot reach admin or editor actions'));
  await expect('Viewer GET /api/users is 403', 403, () =>
    call(viewer.jar, 'GET', '/api/users'));
  await expect('Viewer POST /api/documents is 403', 403, () =>
    call(viewer.jar, 'POST', '/api/documents', { title: 'Nope', body: 'Should not exist' }));
  await expect('Viewer PATCH /api/users/:id/role is 403', 403, () =>
    call(viewer.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'ADMIN' }));

  console.log(c.bold('\n5. Nobody can rewrite their own role through profile update'));
  await expect('Editor PATCH /api/auth/me with role is rejected', 400, () =>
    call(editor.jar, 'PATCH', '/api/auth/me', { role: 'ADMIN' }));
  await expect('Viewer PATCH /api/auth/me with status is rejected', 400, () =>
    call(viewer.jar, 'PATCH', '/api/auth/me', { status: 'ACTIVE', role: 'ADMIN' }));
  await expect('Viewer role is still VIEWER afterwards', 200, async () => {
    const res = await call(viewer.jar, 'GET', '/api/auth/me');
    return { status: res.body?.user?.role === 'VIEWER' ? 200 : 500, body: res.body };
  });

  console.log(c.bold('\n6. Ownership is enforced under the role check'));
  const editorDoc = await call(editor.jar, 'POST', '/api/documents', {
    title: 'Editor private note',
    body: 'Belongs to the editor.',
  });
  const docId = editorDoc.body?.document?.id;
  await expect('Editor can create a document', 201, async () => editorDoc);
  await expect("Viewer reading someone else's document gets 404, not 403", 404, () =>
    call(viewer.jar, 'GET', `/api/documents/${docId}`));
  // 403 rather than 404 is deliberate here. A Viewer holds no document-edit
  // permission at all, so the refusal is about the role and reveals nothing —
  // the answer is identical for an id that exists and one that does not. The
  // 404 above is the other case: an Editor DOES hold edit rights, just not on
  // that row, so telling them "forbidden" would confirm the row exists.
  await expect("Viewer cannot edit someone else's document", 403, () =>
    call(viewer.jar, 'PATCH', `/api/documents/${docId}`, { title: 'Hijacked' }));
  await expect('…and gets the same answer for an id that does not exist', 403, () =>
    call(viewer.jar, 'PATCH', '/api/documents/00000000-0000-4000-8000-000000000000', {
      title: 'Hijacked',
    }));
  const viewerOwned = await call(viewer.jar, 'GET', '/api/documents');
  const viewerDocId = viewerOwned.body?.data?.[0]?.id;
  await expect("Editor cannot edit another user's document — 404, not 403", 404, () =>
    call(editor.jar, 'PATCH', `/api/documents/${viewerDocId}`, { title: 'Hijacked' }));
  await expect('Admin can read any document', 200, () =>
    call(admin.jar, 'GET', `/api/documents/${docId}`));

  console.log(c.bold('\n7. Admin actions succeed and are idempotent'));
  await expect('Admin GET /api/users is 200', 200, () =>
    call(admin.jar, 'GET', '/api/users?page=1&pageSize=5'));
  await expect('Admin promotes the probe to EDITOR', 200, () =>
    call(admin.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'EDITOR' }));
  await expect('Repeating the same promotion still returns 200', 200, () =>
    call(admin.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'EDITOR' }));
  await expect('Admin cannot change their own role', 409, () =>
    call(admin.jar, 'PATCH', `/api/users/${admin.user.id}/role`, { role: 'VIEWER' }));
  await expect('Admin cannot deactivate themselves', 409, () =>
    call(admin.jar, 'PATCH', `/api/users/${admin.user.id}/status`, { status: 'INACTIVE' }));

  console.log(c.bold('\n8. Validation rejects malformed payloads'));
  await expect('role change with an invented role is 400', 400, () =>
    call(admin.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'SUPERADMIN' }));
  await expect('role change with extra keys is 400', 400, () =>
    call(admin.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'VIEWER', tokenVersion: 0 }));
  await expect('non-uuid user id is 400', 400, () =>
    call(admin.jar, 'PATCH', '/api/users/not-a-uuid/role', { role: 'VIEWER' }));

  console.log(c.bold('\n9. Deactivation revokes an existing session immediately'));
  const probe = new Jar();
  await call(probe, 'GET', '/api/auth/csrf');
  await call(probe, 'POST', '/api/auth/login', { email: targetEmail, password: 'ProbePass123!' });
  await expect('probe session works before deactivation', 200, () =>
    call(probe, 'GET', '/api/auth/me'));
  await call(admin.jar, 'PATCH', `/api/users/${target.id}/status`, { status: 'INACTIVE' });
  await expect('the same session is refused on its next request', [401, 403], () =>
    call(probe, 'GET', '/api/auth/me'));
  await expect('an inactive account cannot sign in again', 403, () =>
    call(new Jar(), 'POST', '/api/auth/login', { email: targetEmail, password: 'ProbePass123!' }));

  console.log(c.bold('\n10. Role demotion revokes the session too'));
  await call(admin.jar, 'PATCH', `/api/users/${target.id}/status`, { status: 'ACTIVE' });
  const probe2 = new Jar();
  await call(probe2, 'GET', '/api/auth/csrf');
  await call(probe2, 'POST', '/api/auth/login', { email: targetEmail, password: 'ProbePass123!' });
  await expect('probe session works before demotion', 200, () =>
    call(probe2, 'GET', '/api/auth/me'));
  await call(admin.jar, 'PATCH', `/api/users/${target.id}/role`, { role: 'VIEWER' });
  await expect('session is refused after the role changed', 401, () =>
    call(probe2, 'GET', '/api/auth/me'));

  console.log(c.bold('\n11. Logout invalidates server-side'));
  const temp = await signIn('viewer');
  await call(temp.jar, 'POST', '/api/auth/logout');
  await expect('refresh with the logged-out token is 401', 401, () =>
    call(temp.jar, 'POST', '/api/auth/refresh'));

  // Cleanup
  await call(admin.jar, 'DELETE', `/api/users/${target.id}`);
  if (docId) await call(admin.jar, 'DELETE', `/api/documents/${docId}`);

  console.log(
    `\n${c.bold('Result:')} ${c.green(`${passed} passed`)}, ${failed ? c.red(`${failed} failed`) : '0 failed'}\n`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(c.red(`\nHarness error: ${error.message}\n`));
  process.exit(1);
});
