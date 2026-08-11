/**
 * Seeds a real PostgreSQL database with the demo workforce.
 *
 *   npm run db:seed
 *
 * The data itself lives in src/lib/demo-seed.js so the zero-setup memory demo
 * and the test suite start from exactly the same workforce.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedDemoData } from '../src/lib/demo-seed.js';

const prisma = new PrismaClient();

console.log('Seeding RoleGate…');

seedDemoData(prisma)
  .then(() => console.log('\nDone. Change these passwords before any public deployment.'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
