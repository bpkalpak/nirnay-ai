import express from 'express';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createApiRouter } from './routes/api.js';
import { createAuthMiddleware } from './middleware/auth.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  }, createRateLimiter({ windowMs: 60000, maxRequests: 180 }),
    express.json({ limit: '1mb' }), createAuthMiddleware(), createApiRouter());
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Unknown API route.' }); });
  app.use((err: { status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: err.status === 400 ? 'Invalid request.' : 'Request could not be completed.' });
  });
  return app;
}
