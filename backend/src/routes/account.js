import { Router } from 'express';
import { deleteAccount } from '../services/accountService.js';

// Protected route: mount AFTER requireAuth.
export function accountRoutes(deps) {
  const router = Router();

  router.delete('/me', async (req, res) => {
    await deleteAccount(deps, req.user.id, req.body);
    res.status(204).end();
  });

  return router;
}