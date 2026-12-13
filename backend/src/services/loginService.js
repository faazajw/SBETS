import { AppError } from '../errors.js';
import { getSetting } from './settings.js';

export async function login({ pool, identity }, { email, password }) {
  const bad = () => new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
  const maxFailed = await getSetting(pool, 'auth.max_failed_logins', 5);
  const lockMinutes = await getSetting(pool, 'auth.lockout_minutes', 15);

  const { rows } = await pool.query(
    `SELECT * FROM users WHERE lower(email) = lower($1)`, [String(email ?? '').trim()]);
  let user = rows[0];
  if (!user) throw bad();

  if (user.locked_until && user.locked_until <= new Date()) {   
    await pool.query(`UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1`, [user.id]);
    user = { ...user, failed_login_count: 0, locked_until: null };
  }
  if (user.locked_until) throw new AppError(403, 'ACCOUNT_LOCKED', 'Account temporarily locked. Try again later.');

  if (!(await identity.verifyPassword(user.email, password ?? ''))) {
    await pool.query(
      `UPDATE users
          SET failed_login_count = failed_login_count + 1,
              locked_until = CASE WHEN failed_login_count + 1 >= $2
                                  THEN now() + make_interval(mins => $3) ELSE locked_until END
        WHERE id = $1`,
      [user.id, maxFailed, lockMinutes]);
    throw bad();
  }
  if (user.status === 'pending_verification') throw new AppError(403, 'ACCOUNT_UNVERIFIED', 'Verify your email first.');
  if (user.status === 'suspended') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended.');

  await pool.query(`UPDATE users SET failed_login_count = 0, last_login_at = now() WHERE id = $1`, [user.id]);
  return { customToken: await identity.createCustomToken(user.firebase_uid) };
}