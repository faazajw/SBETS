import { withTransaction } from '../db/unitOfWork.js';
import { validation } from '../errors.js';
import { newToken, hashToken } from './tokens.js';

export async function verifyEmail({ pool, identity }, { token }) {
  const invalid = () => validation({ token: 'This link is invalid or has expired.' });
  if (typeof token !== 'string' || token.length === 0) throw invalid();

  const firebaseUid = await withTransaction(pool, async (db) => {
    // One atomic statement: a token can only be used once, and only before it expires
    const used = await db.query(
      `UPDATE email_tokens SET used_at = now()
        WHERE token_hash = $1 AND purpose = 'email_verification'
          AND used_at IS NULL AND expires_at > now()
        RETURNING user_id`, [hashToken(token)]);
    if (used.rowCount === 0) throw invalid();

    const user = await db.query(
      `UPDATE users SET status = 'active', email_verified_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'pending_verification'
        RETURNING firebase_uid`, [used.rows[0].user_id]);
    if (user.rowCount === 0) throw invalid();   // rolls back the token use as well
    return user.rows[0].firebase_uid;
  });

  await identity.markEmailVerified(firebaseUid);
}

export async function resendVerification({ pool }, { email }) {
  await withTransaction(pool, async (db) => {
    const { rows } = await db.query(
      `SELECT id, email, display_name FROM users
        WHERE lower(email) = lower($1) AND status = 'pending_verification'`,
      [String(email ?? '').trim()]);
    if (!rows[0]) return;   // unknown or already verified: do nothing, the response stays the same
    const user = rows[0];

    await db.query(
      `UPDATE email_tokens SET used_at = now()
        WHERE user_id = $1 AND purpose = 'email_verification' AND used_at IS NULL`, [user.id]);
    const token = newToken();
    await db.query(
      `INSERT INTO email_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, 'email_verification', $2, now() + interval '24 hours')`,
      [user.id, hashToken(token)]);
    await db.query(
      `INSERT INTO outbox_messages (channel, user_id, recipient_email, template_key, payload)
       VALUES ('email', $1, $2, 'email_verification', $3)`,
      [user.id, user.email,
       JSON.stringify({ name: user.display_name, link: `${process.env.APP_URL}/verify-email?token=${token}` })]);
  });
}