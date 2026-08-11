import 'dotenv/config';
import crypto from 'node:crypto';
import { z } from 'zod';

// The memory driver holds everything in one process and forgets it on exit, so
// it mints throwaway signing keys at boot rather than requiring — or shipping —
// any. A postgres run still demands real secrets from the environment.
if (process.env.DB_DRIVER === 'memory') {
  process.env.JWT_ACCESS_SECRET ??= crypto.randomBytes(48).toString('base64url');
  process.env.JWT_REFRESH_SECRET ??= crypto.randomBytes(48).toString('base64url');
}

const bool = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  // `postgres` is the real driver. `memory` swaps storage for an in-process
  // stand-in so the test suite and the zero-setup demo can run without a
  // database; it is never set in any deployment config.
  DB_DRIVER: z.enum(['postgres', 'memory']).default('postgres'),
  DATABASE_URL: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  // Comma-separated browser origins allowed to send credentialed requests.
  CLIENT_ORIGINS: z.string().default('http://localhost:5173'),
  // Set true when the API and the SPA are on different sites (Render + Vercel).
  CROSS_SITE_COOKIES: bool.default('false'),
  COOKIE_DOMAIN: z.string().optional(),
  TRUST_PROXY: bool.default('false'),

  SEED_ADMIN_EMAIL: z.string().email().default('admin@rolegate.dev'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('AdminPass123!'),
  SEED_EDITOR_EMAIL: z.string().email().default('editor@rolegate.dev'),
  SEED_EDITOR_PASSWORD: z.string().min(8).default('EditorPass123!'),
  SEED_VIEWER_EMAIL: z.string().email().default('viewer@rolegate.dev'),
  SEED_VIEWER_PASSWORD: z.string().min(8).default('ViewerPass123!'),
});

const parsed = schema
  .superRefine((value, ctx) => {
    if (value.DB_DRIVER !== 'memory' && !value.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'required unless DB_DRIVER=memory',
      });
    }
  })
  .safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  // Fail fast and loudly: a missing secret must never boot into an insecure default.
  console.error(`\nRoleGate cannot start. Fix these environment variables:\n${issues}\n`);
  process.exit(1);
}

const raw = parsed.data;

export const env = Object.freeze({
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  clientOrigins: raw.CLIENT_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
});

/** Shared flags for the two httpOnly session cookies. */
export const cookieOptions = Object.freeze({
  httpOnly: true,
  secure: env.isProd || env.CROSS_SITE_COOKIES,
  sameSite: env.CROSS_SITE_COOKIES ? 'none' : 'lax',
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
});

export const COOKIE_NAMES = Object.freeze({
  access: 'rg_access',
  refresh: 'rg_refresh',
  csrf: 'rg_csrf',
});
