/**
 * Thin API client.
 *
 * `credentials: 'include'` is the whole point — the session lives in httpOnly
 * cookies the SPA cannot read, so there is no token in localStorage to steal.
 * The only cookie JavaScript touches is the CSRF token, which it echoes back
 * in a header.
 */
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, payload) {
    super(payload?.error?.message ?? 'Something went wrong.');
    this.status = status;
    this.code = payload?.error?.code ?? 'UNKNOWN';
    this.details = payload?.error?.details ?? null;
  }

  /** Flattens Zod field errors into { fieldName: message } for form display. */
  fieldErrors() {
    const source = this.details?.body ?? this.details?.query ?? this.details?.params;
    if (!Array.isArray(source)) return {};
    return Object.fromEntries(source.map((issue) => [issue.field, issue.message]));
  }
}

const readCookie = (name) =>
  document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`))
    ?.split('=')[1];

let refreshing = null;

async function raw(path, { method = 'GET', body, retry = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const csrf = readCookie('rg_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const response = await fetch(`${BASE}/api${path}`, {
    method,
    headers,
    credentials: 'include',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => null);

  // One silent refresh attempt on an expired access token, then replay.
  if (response.status === 401 && retry && !path.startsWith('/auth/refresh') && !path.startsWith('/auth/login')) {
    refreshing = refreshing ?? raw('/auth/refresh', { method: 'POST', retry: false }).catch(() => null);
    const refreshed = await refreshing;
    refreshing = null;
    if (refreshed) return raw(path, { method, body, retry: false });
  }

  if (!response.ok) throw new ApiError(response.status, payload);
  return payload;
}

export const api = {
  bootstrapCsrf: () => raw('/auth/csrf'),
  matrix: () => raw('/auth/matrix'),

  me: () => raw('/auth/me'),
  login: (body) => raw('/auth/login', { method: 'POST', body }),
  register: (body) => raw('/auth/register', { method: 'POST', body }),
  logout: () => raw('/auth/logout', { method: 'POST' }),
  updateProfile: (body) => raw('/auth/me', { method: 'PATCH', body }),
  changePassword: (body) => raw('/auth/me/password', { method: 'POST', body }),

  listUsers: (params) => raw(`/users?${new URLSearchParams(params)}`),
  userStats: () => raw('/users/stats'),
  auditLog: (params) => raw(`/users/audit?${new URLSearchParams(params)}`),
  changeRole: (id, role) => raw(`/users/${id}/role`, { method: 'PATCH', body: { role } }),
  changeStatus: (id, status) => raw(`/users/${id}/status`, { method: 'PATCH', body: { status } }),
  deleteUser: (id) => raw(`/users/${id}`, { method: 'DELETE' }),

  listDocuments: (params) => raw(`/documents?${new URLSearchParams(params)}`),
  createDocument: (body) => raw('/documents', { method: 'POST', body }),
  updateDocument: (id, body) => raw(`/documents/${id}`, { method: 'PATCH', body }),
  deleteDocument: (id) => raw(`/documents/${id}`, { method: 'DELETE' }),
};
