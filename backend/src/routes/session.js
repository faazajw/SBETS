import { Router } from 'express';
import { AppError } from '../errors.js';

const bearer = (req) => {
  const h = req.get('Authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
};

export const toProfile = (u) => ({
  id: u.id,
  name: u.display_name,
  email: u.email,
  role: u.role,
  currency: u.currency_code,
  timeZone: u.time_zone,
});

// Public route: the session does not exist yet, so the token is verified here.
export function sessionRoutes(deps) {
  const router = Router();

  router.post('/auth/session', async (req, res) => {
    const token = bearer(req);
    if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');
    let claims;
    try {
      claims = await deps.verifyToken(token);
    } catch {
      throw new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired token.');
    }

    const { rows } = await deps.pool.query(`SELECT * FROM users WHERE firebase_uid = $1`, [claims.uid]);
    const user = rows[0];
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired token.');
    if (user.status === 'pending_verification') throw new AppError(403, 'ACCOUNT_UNVERIFIED', 'Verify your email first.');
    if (user.status === 'suspended') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended.');

    await deps.pool.query(
      `INSERT INTO sessions (user_id, auth_time) VALUES ($1, $2)
       ON CONFLICT (user_id, auth_time) DO UPDATE SET last_activity_at = now()`,
      [user.id, claims.auth_time]);
    res.json({ user: toProfile(user) });
  });

  return router;
}