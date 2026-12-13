import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './errors.js';
import { publicAuthRoutes } from './routes/auth.js';
import { sessionRoutes } from './routes/session.js';
import { meRoutes } from './routes/me.js';
import { categoryRoutes } from './routes/categories.js';
import { requireAuth } from './middleware/auth.js';

export function createApp(deps) {
  const app = express();
  app.use(helmet());
  app.use(express.json());

  app.get('/api/v1/health', async (req, res) => {
    await deps.pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/api/v1', publicAuthRoutes(deps));
  app.use('/api/v1', sessionRoutes(deps));

  app.use('/api/v1', requireAuth(deps));

  app.use('/api/v1', meRoutes(deps));
  app.use('/api/v1', categoryRoutes(deps));

  app.use(errorHandler);
  return app;
}