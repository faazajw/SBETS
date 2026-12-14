import { Router } from 'express';
import { dashboard, expenseSummary } from '../services/overviewService.js';

// Protected routes: mount AFTER requireAuth.
export function overviewRoutes(deps) {
  const router = Router();

  router.get('/dashboard', async (req, res) => {
    res.json(await dashboard(deps, req.user, req.query));
  });
  router.get('/reports/summary', async (req, res) => {
    res.json(await expenseSummary(deps, req.user, req.query));
  });

  return router;
}