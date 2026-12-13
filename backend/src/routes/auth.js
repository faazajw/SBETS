import { Router } from 'express';
import { register } from '../services/authService.js'; 
import { login } from '../services/loginService.js';
import { verifyEmail, resendVerification } from '../services/verificationService.js';
import { createAuthLimiter } from '../middleware/rateLimit.js';
import { AppError } from '../errors.js';
import { bearer, toProfile } from '../middleware/auth.js';

export function publicAuthRoutes(deps) {
  const router = Router();
  
  router.use('/auth', createAuthLimiter(deps.authRateLimit)); 

  router.post('/auth/register', async (req, res) => {
    await register(deps, req.body);
    res.status(201).json({ message: 'Check your email to verify your account.' });
  });

  router.post('/auth/login', async (req, res) => {
    res.json(await login(deps, req.body));
  });

  router.get('/auth/verify', async (req, res) => {
    const { token } = req.query;
    if (!token) {
      return res.status(400).json({ message: 'Token is required' });
    }
    const result = await verifyEmail(deps, token);
    res.json(result);
  });

  router.post('/auth/verify-email', async (req, res) => {
    await verifyEmail(deps, req.body);
    res.json({ message: 'Your email has been verified. You can now log in.' });
  });

  router.post('/auth/resend-verification', async (req, res) => {
    await resendVerification(deps, req.body);
    res.json({ message: 'If this email needs verification, a new link has been sent.' });
  });

  return router;
}