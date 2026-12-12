import { Router } from 'express';
import { toProfile } from '../middleware/auth.js';

export function protectedRoutes(deps) {
  const router = Router();

  router.get('/me', (req, res) => {
    res.json({ user: toProfile(req.user.row) });
  });

  router.post('/auth/logout', async (req, res) => {
    await deps.pool.query(
      `UPDATE sessions SET revoked_at = now() WHERE id = $1`,
      [req.user.sessionId]);
    res.status(204).end();
  });

  return router;
}