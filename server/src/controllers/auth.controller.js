import { asyncHandler } from '../lib/errors.js';
import { COOKIE_NAMES, cookieOptions, env } from '../config/env.js';
import { issueCsrfCookie } from '../middleware/csrf.js';
import * as authService from '../services/auth.service.js';
import * as userService from '../services/user.service.js';
import { ROLE_PERMISSIONS, permissionMatrix } from '../rbac/permissions.js';

const context = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

function setSessionCookies(res, { accessToken, refreshToken }) {
  res.cookie(COOKIE_NAMES.access, accessToken, { ...cookieOptions, maxAge: 15 * 60 * 1000 });
  res.cookie(COOKIE_NAMES.refresh, refreshToken, {
    ...cookieOptions,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
  issueCsrfCookie(res);
}

function clearSessionCookies(res) {
  const base = { ...cookieOptions, maxAge: 0 };
  res.clearCookie(COOKIE_NAMES.access, base);
  res.clearCookie(COOKIE_NAMES.refresh, { ...base, path: '/api/auth' });
  res.clearCookie(COOKIE_NAMES.csrf, { ...base, httpOnly: false });
}

const withPermissions = (user) => ({ ...user, permissions: ROLE_PERMISSIONS[user.role] ?? [] });

export const register = asyncHandler(async (req, res) => {
  const user = await authService.registerUser(req.body, context(req));
  const session = await authService.authenticateWithPassword(
    { email: req.body.email, password: req.body.password },
    context(req),
  );
  setSessionCookies(res, session);
  res.status(201).json({ user: withPermissions(session.user ?? user) });
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.authenticateWithPassword(req.body, context(req));
  setSessionCookies(res, result);
  res.json({ user: withPermissions(result.user) });
});

export const refresh = asyncHandler(async (req, res) => {
  const result = await authService.rotateSession(req.cookies?.[COOKIE_NAMES.refresh], context(req));
  setSessionCookies(res, result);
  res.json({ user: withPermissions(result.user) });
});

export const logout = asyncHandler(async (req, res) => {
  await authService.revokeSession(req.cookies?.[COOKIE_NAMES.refresh], req.user?.id, req.ip);
  clearSessionCookies(res);
  res.json({ ok: true });
});

/** The session view the SPA boots from — identity plus the exact grant list. */
export const me = asyncHandler(async (req, res) => {
  const { tokenVersion, ...user } = req.user;
  res.json({ user: withPermissions(user) });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateOwnProfile(req.user.id, req.body);
  res.json({ user: withPermissions(user) });
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changeOwnPassword(req.user.id, req.body);
  clearSessionCookies(res);
  res.json({ ok: true, message: 'Password changed. Sign in again.' });
});

/**
 * Bootstrap endpoint. The SPA calls this before its first write so it holds a
 * CSRF token even while signed out, which lets login and registration sit behind
 * the same double-submit check as every other state-changing route.
 */
export const csrf = asyncHandler(async (_req, res) => {
  const token = issueCsrfCookie(res);
  res.json({ csrfToken: token });
});

/** Public, read-only: lets the UI render the same matrix the server enforces. */
export const matrix = asyncHandler(async (_req, res) => res.json(permissionMatrix()));
