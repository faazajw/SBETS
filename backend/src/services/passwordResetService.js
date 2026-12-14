import { withTransaction } from '../db/unitOfWork.js';
import { validation } from '../errors.js';
import { newToken, hashToken } from './tokens.js';
import { enqueueEmail } from './outbox.js';
import { PASSWORD_RULE, PASSWORD_MESSAGE } from './passwordPolicy.js';

const invalidLink = () => validation({ token: 'This link is invalid or has expired.' });

export async function forgotPassword({ pool }, { email } = {}) {
  await withTransaction(pool, async (db) => {
    const { rows } = await db.query(
      `SELECT id, email, display_name FROM users WHERE lower(email) = lower($1) AND status = 'active'`,
      [String(email ?? '').trim()]);
    if (!rows[0]) return;   // unknown or inactive: do nothing, the response stays the same
    const user = rows[0];

    await db.query(
      `UPDATE email_tokens SET used_at = now()
        WHERE user_id = $1 AND purpose = 'password_reset' AND used_at IS NULL`, [user.id]);
    const token = newToken();
    await db.query(
      `INSERT INTO email_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, 'password_reset', $2, now() + interval '30 minutes')`,
      [user.id, hashToken(token)]);
    await enqueueEmail(db, {
      userId: user.id, to: user.email, template: 'password_reset',
      payload: { name: user.display_name, link: `${process.env.APP_URL}/reset-password?token=${token}` },
    });
  });
}

export async function resetPassword({ pool, identity }, { token, newPassword } = {}) {
  if (!PASSWORD_RULE.test(String(newPassword ?? ''))) throw validation({ newPassword: PASSWORD_MESSAGE });
  if (typeof token !== 'string' || token.length === 0) throw invalidLink();

  const firebaseUid = await withTransaction(pool, async (db) => {
    const used = await db.query(
      `UPDATE email_tokens SET used_at = now()
        WHERE token_hash = $1 AND purpose = 'password_reset' AND used_at IS NULL AND expires_at > now()
        RETURNING user_id`, [hashToken(token)]);
    if (used.rowCount === 0) throw invalidLink();

    const { rows } = await db.query(
      `UPDATE users SET failed_login_count = 0, locked_until = NULL, updated_at = now()
        WHERE id = $1 RETURNING id, email, firebase_uid, display_name`, [used.rows[0].user_id]);
    const user = rows[0];

    await identity.setPassword(user.firebase_uid, newPassword);   // if this fails, the token is not consumed
    await db.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
    await enqueueEmail(db, {
      userId: user.id, to: user.email, template: 'password_changed', payload: { name: user.display_name },
    });
    return user.firebase_uid;
  });
  await identity.revokeSessions(firebaseUid);
}