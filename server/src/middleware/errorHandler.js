import { ApiError } from '../lib/errors.js';
import { env } from '../config/env.js';

export const notFoundHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.originalUrl}` },
  });
};

// eslint-disable-next-line no-unused-vars
export const errorHandler = (error, req, res, _next) => {
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
    });
  }

  // A body the client got wrong is the client's error, not ours — answering 500
  // would both mislead the caller and bury a real fault in the logs.
  if (error?.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'That request body is too large.' },
    });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({
      error: { code: 'MALFORMED_JSON', message: 'The request body is not valid JSON.' },
    });
  }

  if (error?.code === 'P2002') {
    return res.status(409).json({
      error: { code: 'CONFLICT', message: 'That value is already taken.' },
    });
  }
  if (error?.code === 'P2025') {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
  }

  console.error('[rolegate] unhandled error', error);
  return res.status(500).json({
    error: {
      code: 'INTERNAL',
      message: 'Something went wrong on our side.',
      ...(env.isProd ? {} : { debug: String(error?.message ?? error) }),
    },
  });
};
