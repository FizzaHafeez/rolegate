/**
 * Serverless entry point (Vercel).
 *
 * The long-running server in src/index.js is the primary target — it is what
 * `npm start` runs on Railway, Render or any container host. This file exists so
 * the same application can also run as a serverless function, which is what
 * makes a card-free Vercel deployment possible.
 *
 * Nothing about the app changes: createApp() builds the identical middleware
 * stack, so every role check, guard and header is the same code.
 */
import { createApp } from '../src/app.js';

const app = createApp();

export default function handler(req, res) {
  // Some rewrite configurations strip the /api prefix before the function sees
  // the request. The Express router mounts everything under /api, so restore it
  // when it is missing rather than depending on platform-specific behaviour.
  if (!req.url.startsWith('/api')) {
    req.url = req.url === '/' ? '/api' : `/api${req.url}`;
  }
  return app(req, res);
}
