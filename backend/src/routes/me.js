import { Router } from 'express';
import { toProfile } from './session.js';

// Protected routes: mount these AFTER requireAuth.
export function meRoutes(deps) {
  const router = Router();

  router.get('/me', async (req, res) => {
    const { rows } = await deps.pool.query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
    res.json({ user: toProfile(rows[0]) });
  });

  router.post('/auth/logout', async (req, res) => {
    await deps.pool.query(`UPDATE sessions SET revoked_at = now() WHERE id = $1`, [req.user.sessionId]);
    res.status(204).end();
  });

  return router;
}