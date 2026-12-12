import { withTransaction } from '../db/unitOfWork.js';
import { AppError, validation } from '../errors.js';
import { newToken, hashToken } from './tokens.js';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'This email address is already registered.');

export function validateRegister(input = {}) {
  const f = {};
  const email = String(input.email ?? '').trim();
  if (!EMAIL_RULE.test(email) || email.length > 254) f.email = 'Enter a valid email address.';
  if (!PASSWORD_RULE.test(String(input.password ?? ''))) {
    f.password = 'Use at least 8 characters with an uppercase letter, a lowercase letter, and a digit.';
  }
  const name = String(input.name ?? '').trim();
  if (name.length < 1 || name.length > 100) f.name = 'Enter your name (1 to 100 characters).';
  if (!/^[A-Z]{3}$/.test(input.currency ?? '')) f.currency = 'Choose a currency.';
  if (!Intl.supportedValuesOf('timeZone').includes(input.timeZone)) f.timeZone = 'Choose a time zone.';
  if (input.acceptTerms !== true) f.acceptTerms = 'You must accept the terms.';
  return f;
}

export async function register({ pool, identity }, input) {
  const fields = validateRegister(input);
  if (Object.keys(fields).length) throw validation(fields);

  const email = String(input.email).trim();
  const name = String(input.name).trim();
  const uid = await identity.createUser(email, input.password);
  if (!uid) throw emailTaken();

  const token = newToken();
  try {
    await withTransaction(pool, async (db) => {
      const { rows } = await db.query(
        `INSERT INTO users (email, firebase_uid, display_name, currency_code, time_zone,
                            terms_version, terms_accepted_at)
         VALUES ($1, $2, $3, $4, $5, 'v1', now()) RETURNING id`,
        [email, uid, name, input.currency, input.timeZone]);
      const userId = rows[0].id;
      await db.query(
        `INSERT INTO email_tokens (user_id, purpose, token_hash, expires_at)
         VALUES ($1, 'email_verification', $2, now() + interval '24 hours')`,
        [userId, hashToken(token)]);
      await db.query(
        `INSERT INTO outbox_messages (channel, user_id, recipient_email, template_key, payload)
         VALUES ('email', $1, $2, 'email_verification', $3)`,
        [userId, email, JSON.stringify({ name, link: `${process.env.APP_URL}/verify-email?token=${token}` })]);
    });
  } catch (err) {
    await identity.deleteUser(uid);
    if (err.code === '23505') throw emailTaken();
    throw err;
  }
}

export async function verifyEmail(deps, token) {
  const { pool } = deps;
  const tokenHash = hashToken(token);

  return await withTransaction(pool, async (db) => {
    const tokenResult = await db.query(
      `SELECT user_id FROM email_tokens 
       WHERE token_hash = $1 AND purpose = 'email_verification' AND expires_at > now()`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      throw new AppError(400, 'INVALID_TOKEN', 'Token is invalid or has expired.');
    }

    const userId = tokenResult.rows[0].user_id;

    await db.query(
      `UPDATE users SET status = 'active', email_verified_at = now() WHERE id = $1`,
      [userId]
    );

    await db.query(
      `DELETE FROM email_tokens WHERE user_id = $1 AND purpose = 'email_verification'`,
      [userId]
    );

    return { message: 'Email verified successfully' };
  });
}