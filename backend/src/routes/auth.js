import { Router } from 'express';
import { register, verifyEmail } from '../services/authService.js';

export function publicAuthRoutes(deps) {
  const router = Router();

  router.post('/auth/register', async (req, res) => {
    await register(deps, req.body);
    res.status(201).json({ message: 'Check your email to verify your account.' });
  });

  router.get('/auth/verify', async (req, res) => {
    const { token } = req.query;
    if (!token) {
      return res.status(400).json({ message: 'Token is required' });
    }
    const result = await verifyEmail(deps, token);
    res.json(result);
  });

  return router;
}