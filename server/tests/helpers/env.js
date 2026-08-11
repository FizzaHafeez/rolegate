/**
 * Imported first by every test file. ES modules evaluate in declaration order,
 * so these values are in place before config/env.js reads process.env.
 *
 * The secrets here are throwaway values for a process that never leaves the test
 * runner. Real ones come from the environment and are never committed.
 */
process.env.NODE_ENV = 'test';
process.env.DB_DRIVER = 'memory';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-not-used-anywhere-real-0001';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-not-used-anywhere-real-002';
process.env.CLIENT_ORIGINS = 'http://localhost:5173';
process.env.ACCESS_TOKEN_TTL ??= '15m';
