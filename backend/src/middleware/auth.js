import { AppError } from '../errors.js';
import { getSetting } from '../services/settings.js';

export const bearer = (req) => {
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

export function requireAuth({ pool, verifyToken }) {
  return async (req, res, next) => {
    try {
      const token = bearer(req);
      if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required.');

      let claims;
      try {
        claims = await verifyToken(token);
      } catch {
        throw new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired token.');
      }

      const { rows } = await pool.query(
        `SELECT u.*, s.id AS session_id, s.revoked_at
           FROM users u JOIN sessions s ON s.user_id = u.id
          WHERE u.firebase_uid = $1 AND s.auth_time = $2`,
        [claims.uid, claims.auth_time]);
      const row = rows[0];

      if (!row || row.revoked_at) {
        throw new AppError(401, 'SESSION_EXPIRED', 'Session ended. Log in again.');
      }
      if (row.status === 'suspended') {
        throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended.');
      }
      if (row.status !== 'active') {
        throw new AppError(403, 'ACCOUNT_UNVERIFIED', 'Verify your email first.');
      }

      const idleMinutes = await getSetting(pool, 'session.idle_timeout_minutes', 30);
      const touched = await pool.query(
        `UPDATE sessions SET last_activity_at = now()
          WHERE id = $1 AND last_activity_at > now() - make_interval(mins => $2)
          RETURNING id`,
        [row.session_id, idleMinutes]);
      if (touched.rowCount === 0) {
        throw new AppError(401, 'SESSION_EXPIRED', 'Session timed out. Log in again.');
      }

      req.user = {
        id: row.id,
        role: row.role,
        currency: row.currency_code,
        timeZone: row.time_zone,
        sessionId: row.session_id,
        row,
      };
      next();
    } catch (err) {
      next(err);   // let errorHandler build the VW-007 error body
    }
  };
}