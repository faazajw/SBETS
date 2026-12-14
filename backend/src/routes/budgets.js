import { Router } from 'express';
import { getBudget, putBudget, deleteBudget, copyPrevious } from '../services/budgetService.js';

// Protected routes: mount AFTER requireAuth.
export function budgetRoutes(deps) {
  const router = Router();

  router.get('/budgets/:month', async (req, res) => {
    res.json(await getBudget(deps, req.user, req.params.month));
  });
  router.put('/budgets/:month', async (req, res) => {
    res.json(await putBudget(deps, req.user, req.params.month, req.body));
  });
  router.delete('/budgets/:month', async (req, res) => {
    await deleteBudget(deps, req.user, req.params.month);
    res.status(204).end();
  });
  router.post('/budgets/:month/copy-previous', async (req, res) => {
    res.json(await copyPrevious(deps, req.user, req.params.month));
  });

  return router;
}