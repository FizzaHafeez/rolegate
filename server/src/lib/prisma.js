import { env } from '../config/env.js';
import { createMemoryClient } from './memory-db.js';

/**
 * One database handle for the whole process.
 *
 * Production and normal development both run `postgres`: PostgreSQL behind
 * Prisma, which is what the schema, migrations and deployment configs target.
 * The `memory` driver is a test/demo affordance only — see lib/memory-db.js.
 * Every service, middleware and route is identical under either driver.
 */
const globalForPrisma = globalThis;

async function createClient() {
  if (env.DB_DRIVER === 'memory') return createMemoryClient();

  const { PrismaClient } = await import('@prisma/client');
  return new PrismaClient({ log: env.isProd ? ['error'] : ['warn', 'error'] });
}

export const prisma = globalForPrisma.__rolegatePrisma ?? (await createClient());

if (!env.isProd) globalForPrisma.__rolegatePrisma = prisma;
