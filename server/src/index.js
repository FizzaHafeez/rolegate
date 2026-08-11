import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { seedDemoData } from './lib/demo-seed.js';

// The memory driver starts empty every boot, so the demo workforce is loaded
// here. With PostgreSQL, seeding is a deliberate one-off (`npm run db:seed`) and
// this branch never runs.
if (env.DB_DRIVER === 'memory') {
  console.log('[rolegate] DB_DRIVER=memory — data lives in this process only.');
  await seedDemoData(prisma);
}

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`[rolegate] API listening on :${env.PORT} (${env.NODE_ENV})`);
  console.log(`[rolegate] allowed origins: ${env.clientOrigins.join(', ')}`);
});

const shutdown = async (signal) => {
  console.log(`[rolegate] ${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
