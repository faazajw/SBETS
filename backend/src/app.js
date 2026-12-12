import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './errors.js';

// deps = { pool, verifyToken, mailer }. All dependencies are injected so the app is easy to test.
export function createApp(deps) {
  const app = express();
  app.use(helmet());
  app.use(express.json());

  app.get('/api/v1/health', async (req, res) => {
    await deps.pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  // Next stages: app.use('/api/v1', authRoutes(deps)); and so on.

  app.use(errorHandler);
  return app;
}