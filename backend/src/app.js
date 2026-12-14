import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './errors.js';
import { publicAuthRoutes } from './routes/auth.js';
import { sessionRoutes } from './routes/session.js';
import { meRoutes } from './routes/me.js';
import { categoryRoutes } from './routes/categories.js';
import { requireAuth } from './middleware/auth.js';
import { profileRoutes, publicProfileRoutes } from './routes/profile.js';
import { passwordResetRoutes } from './routes/passwordReset.js';
import { accountRoutes } from './routes/account.js';
import { transactionRoutes } from './routes/transactions.js';
import { budgetRoutes } from './routes/budgets.js';
import { overviewRoutes } from './routes/overview.js';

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
  app.use('/api/v1', publicProfileRoutes(deps));
  app.use('/api/v1', passwordResetRoutes(deps)); 

  app.use('/api/v1', requireAuth(deps));
  app.use('/api/v1', accountRoutes(deps)); 
  app.use('/api/v1', transactionRoutes(deps));  
  app.use('/api/v1', budgetRoutes(deps)); 
  app.use('/api/v1', overviewRoutes(deps)); 

  app.use('/api/v1', meRoutes(deps));
  app.use('/api/v1', profileRoutes(deps));
  app.use('/api/v1', categoryRoutes(deps));

  app.use(errorHandler);
  return app;
}