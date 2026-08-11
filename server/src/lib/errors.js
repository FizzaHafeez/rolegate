/**
 * One error shape for the whole API. Controllers throw, the error middleware
 * renders. Status codes are chosen deliberately:
 *   401 — we do not know who you are (no/expired session)
 *   403 — we know who you are and you are not allowed
 *   404 — either it does not exist, or you are not permitted to learn that it does
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message = 'Request could not be processed.', details) {
    return new ApiError(400, 'BAD_REQUEST', message, details);
  }

  static unauthorized(message = 'Sign in to continue.') {
    return new ApiError(401, 'UNAUTHENTICATED', message);
  }

  static forbidden(message = 'Your role does not permit this action.', details) {
    return new ApiError(403, 'FORBIDDEN', message, details);
  }

  static notFound(message = 'Not found.') {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static conflict(message = 'That conflicts with the current state.') {
    return new ApiError(409, 'CONFLICT', message);
  }

  static tooMany(message = 'Too many attempts. Try again shortly.') {
    return new ApiError(429, 'RATE_LIMITED', message);
  }
}

/** Wraps async route handlers so rejected promises reach the error middleware. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
