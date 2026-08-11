import http from 'node:http';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma.js';
import { seedDemoData, demoCredentials, FILLER_PASSWORD } from '../../src/lib/demo-seed.js';

export const credentials = demoCredentials();
export const fillerPassword = FILLER_PASSWORD;

/** Seeded accounts the tests reach for by name. */
export const accounts = {
  admin: credentials.admin,
  editor: credentials.editor,
  viewer: credentials.viewer,
  secondAdmin: { email: 'clara.nwosu@rolegate.dev', password: FILLER_PASSWORD },
  inactiveViewer: { email: 'sofia.marchetti@rolegate.dev', password: FILLER_PASSWORD },
  spareViewer: { email: 'tobias.wren@rolegate.dev', password: FILLER_PASSWORD },
};

/**
 * One HTTP client per persona, each with its own cookie jar, so an Admin session
 * and an Editor session can be held side by side exactly as two real browsers
 * would hold them.
 *
 * `origin` decides which kind of caller this is. An agent with an origin behaves
 * like a browser: it sends the header and echoes the CSRF cookie. An agent
 * without one behaves like curl or Postman — which is the client the assignment
 * asks us to prove the permission boundary against.
 */
export class Agent {
  constructor(baseUrl, { origin = null, label = 'client' } = {}) {
    this.baseUrl = baseUrl;
    this.origin = origin;
    this.label = label;
    this.cookies = new Map();
  }

  absorb(response) {
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async request(method, path, body, extraHeaders = {}) {
    const headers = { accept: 'application/json', ...extraHeaders };

    if (this.cookies.size) {
      headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (this.origin) {
      headers.origin = this.origin;
      const csrf = this.cookies.get('rg_csrf');
      if (csrf && !('x-csrf-token' in headers)) headers['x-csrf-token'] = csrf;
    }
    if (body !== undefined) headers['content-type'] = 'application/json';

    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    });

    this.absorb(response);
    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    return { status: response.status, body: parsed, text, headers: response.headers };
  }

  get = (path, headers) => this.request('GET', path, undefined, headers);
  post = (path, body, headers) => this.request('POST', path, body, headers);
  patch = (path, body, headers) => this.request('PATCH', path, body, headers);
  delete = (path, headers) => this.request('DELETE', path, undefined, headers);

  /** Browser-style agents pick up a CSRF token before their first write. */
  async primeCsrf() {
    if (this.origin) await this.get('/api/auth/csrf');
    return this;
  }

  async login({ email, password }) {
    await this.primeCsrf();
    const response = await this.post('/api/auth/login', { email, password });
    return response;
  }
}

/**
 * Boots the real application on an ephemeral port against a freshly seeded
 * in-memory database. Nothing about the request pipeline is stubbed: the same
 * helmet, CORS, rate limiting, CSRF, authenticate and authorize middleware that
 * production runs handle every request these tests make.
 */
export async function startTestServer() {
  prisma.$reset();
  await seedDemoData(prisma, { rounds: 4, quiet: true });

  const server = http.createServer(createApp());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    prisma,
    /** A direct API client — no Origin header, like curl or Postman. */
    api: (label) => new Agent(baseUrl, { label }),
    /** A browser-like client — sends Origin and echoes the CSRF cookie. */
    browser: (label) => new Agent(baseUrl, { origin: 'http://localhost:5173', label }),
    async signIn(account, { asBrowser = false } = {}) {
      const agent = asBrowser
        ? new Agent(baseUrl, { origin: 'http://localhost:5173' })
        : new Agent(baseUrl);
      const response = await agent.login(account);
      if (response.status !== 200) {
        throw new Error(`sign-in failed for ${account.email}: ${response.status} ${response.text}`);
      }
      return agent;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** Finds a seeded user id by email, straight from the store. */
export const findUserId = async (email) => {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  return user?.id ?? null;
};
