import { Router } from 'express';
import {
  updateProfile, changePassword, requestEmailChange, confirmEmailChange,
} from '../services/profileService.js';
import { toProfile } from './session.js';

// Protected routes: mount AFTER requireAuth.
export function profileRoutes(deps) {
  const router = Router();

  router.patch('/me', async (req, res) => {
    res.json({ user: toProfile(await updateProfile(deps, req.user.id, req.body)) });
  });

  router.post('/me/password', async (req, res) => {
    await changePassword(deps, req.user.id, req.body);
    res.json({ message: 'Password changed. Log in again.' });
  });

  router.post('/me/email', async (req, res) => {
    await requestEmailChange(deps, req.user.id, req.body);
    res.json({ message: 'Check your new email address to confirm the change.' });
  });

  return router;
}

// Public route: the emailed token proves who you are. Mount BEFORE requireAuth.
export function publicProfileRoutes(deps) {
  const router = Router();

  router.post('/me/email/confirm', async (req, res) => {
    await confirmEmailChange(deps, req.body);
    res.json({ message: 'Your email address has been changed.' });
  });

  return router;
}