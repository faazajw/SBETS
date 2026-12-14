import { Router } from 'express';
import { forgotPassword, resetPassword } from '../services/passwordResetService.js';

// Public routes: mount BEFORE requireAuth, after publicAuthRoutes (so the rate limit applies).
export function passwordResetRoutes(deps) {
  const router = Router();

  router.post('/auth/password/forgot', async (req, res) => {
    await forgotPassword(deps, req.body);
    res.json({ message: 'If this email belongs to an account, a reset link has been sent.' });
  });

  router.post('/auth/password/reset', async (req, res) => {
    await resetPassword(deps, req.body);
    res.json({ message: 'Your password has been changed. You can now log in.' });
  });

  return router;
}