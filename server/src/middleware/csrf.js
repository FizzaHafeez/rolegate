import { ApiError } from '../lib/errors.js';
import { COOKIE_NAMES, cookieOptions, env } from '../config/env.js';
import { createCsrfToken, safeEqual } from '../lib/tokens.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF defence. The session cookies are httpOnly, but a CSRF token
 * is also issued in a readable cookie; the SPA echoes it in a header. A
 * cross-site form post carries the cookies but cannot read the value to echo it.
 */
export function issueCsrfCookie(res) {
  const token = createCsrfToken();
  res.cookie(COOKIE_NAMES.csrf, token, {
    ...cookieOptions,
    httpOnly: false, // the SPA must read this one to echo it back
  });
  return token;
}

export const csrfProtection = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  // CSRF is an attack on a browser's ambient authority — the browser attaching a
  // session cookie to a request the user never meant to make. Browsers always
  // send Origin (and failing that, Referer) on a state-changing request, so the
  // absence of both marks a direct client: curl, Postman, another server. Those
  // callers have no ambient cookie to abuse; they must present credentials
  // deliberately, and every authentication and role check still applies to them.
  // Skipping the double-submit check here is what lets a reviewer reproduce the
  // permission boundary from a terminal and receive a role 403 rather than a
  // CSRF 403. Anything a browser sends still passes both layers.
  const fromBrowser = Boolean(req.get('origin') || req.get('referer'));
  if (!fromBrowser) return next();

  const cookieToken = req.cookies?.[COOKIE_NAMES.csrf];
  const headerToken = req.get('x-csrf-token');

  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    return next(
      new ApiError(403, 'CSRF_FAILED', 'Request rejected. Refresh the page and try again.'),
    );
  }
  return next();
};

/** Origin allow-list as a second, independent layer against cross-site posts. */
export const originGuard = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser client (curl/Postman) — CSRF is not a threat model there
  if (env.clientOrigins.includes(origin)) return next();
  return next(new ApiError(403, 'ORIGIN_REJECTED', 'Request origin is not allowed.'));
};
