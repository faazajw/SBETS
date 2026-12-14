import { withTransaction } from '../db/unitOfWork.js';
import { AppError, validation } from '../errors.js';
import { newToken, hashToken } from './tokens.js';
import { enqueueEmail } from './outbox.js';
import { getUser } from './users.js';
import { PASSWORD_RULE, PASSWORD_MESSAGE, EMAIL_RULE } from './passwordPolicy.js';

const wrongPassword = () => new AppError(401, 'INVALID_CREDENTIALS', 'The current password is incorrect.');
const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'This email address is already registered.');
const invalidLink = () => validation({ token: 'This link is invalid or has expired.' });

export async function updateProfile({ pool }, userId, input = {}) {
  const fields = {};
  const sets = [];
  const params = [userId];
  const add = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };

  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (name.length < 1 || name.length > 100) fields.name = 'Enter your name (1 to 100 characters).';
    else add('display_name', name);
  }
  if (input.timeZone !== undefined) {
    if (!Intl.supportedValuesOf('timeZone').includes(input.timeZone)) fields.timeZone = 'Choose a time zone.';
    else add('time_zone', input.timeZone);
  }
  if (input.currency !== undefined) {
    if (!/^[A-Z]{3}$/.test(input.currency)) fields.currency = 'Choose a currency.';
    else add('currency_code', input.currency);
  }
  if (Object.keys(fields).length) throw validation(fields);
  if (sets.length === 0) throw validation({ body: 'Send at least one field to update.' });

  const { rows } = await pool.query(
    `UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, params);
  return rows[0];
}

export async function changePassword({ pool, identity }, userId, { currentPassword, newPassword } = {}) {
  if (!PASSWORD_RULE.test(String(newPassword ?? ''))) throw validation({ newPassword: PASSWORD_MESSAGE });
  const user = await getUser(pool, userId);
  if (!(await identity.verifyPassword(user.email, String(currentPassword ?? '')))) throw wrongPassword();

  await withTransaction(pool, async (db) => {
    await identity.setPassword(user.firebase_uid, newPassword);   // if this fails, nothing below is saved
    await db.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
    await enqueueEmail(db, {
      userId, to: user.email, template: 'password_changed', payload: { name: user.display_name },
    });
  });
  await identity.revokeSessions(user.firebase_uid);
}

export async function requestEmailChange({ pool, identity }, userId, { newEmail, currentPassword } = {}) {
  const user = await getUser(pool, userId);
  const email = String(newEmail ?? '').trim();
  if (!EMAIL_RULE.test(email) || email.length > 254) throw validation({ newEmail: 'Enter a valid email address.' });
  if (email.toLowerCase() === user.email.toLowerCase()) throw validation({ newEmail: 'Enter a different email address.' });
  if (!(await identity.verifyPassword(user.email, String(currentPassword ?? '')))) throw wrongPassword();

  const taken = await pool.query(`SELECT 1 FROM users WHERE lower(email) = lower($1)`, [email]);
  if (taken.rowCount > 0) throw emailTaken();

  const token = newToken();
  await withTransaction(pool, async (db) => {
    await db.query(
      `UPDATE email_tokens SET used_at = now()
        WHERE user_id = $1 AND purpose = 'email_change' AND used_at IS NULL`, [userId]);
    await db.query(
      `INSERT INTO email_tokens (user_id, purpose, token_hash, new_email, expires_at)
       VALUES ($1, 'email_change', $2, $3, now() + interval '24 hours')`,
      [userId, hashToken(token), email]);
    await enqueueEmail(db, {   // the link goes to the NEW address
      userId, to: email, template: 'email_change',
      payload: { name: user.display_name, link: `${process.env.APP_URL}/confirm-email-change?token=${token}` },
    });
  });
}

export async function confirmEmailChange({ pool, identity }, { token } = {}) {
  if (typeof token !== 'string' || token.length === 0) throw invalidLink();

  const change = await withTransaction(pool, async (db) => {
    const used = await db.query(
      `UPDATE email_tokens SET used_at = now()
        WHERE token_hash = $1 AND purpose = 'email_change' AND used_at IS NULL AND expires_at > now()
        RETURNING user_id, new_email`, [hashToken(token)]);
    if (used.rowCount === 0) throw invalidLink();

    const { user_id: userId, new_email: newEmail } = used.rows[0];
    const before = await getUser(db, userId);
    try {
      await db.query(`UPDATE users SET email = $2, updated_at = now() WHERE id = $1`, [userId, newEmail]);
    } catch (err) {
      if (err.code === '23505') throw emailTaken();
      throw err;
    }
    return { userId, newEmail, oldEmail: before.email, uid: before.firebase_uid };
  });

  try {
    await identity.updateEmail(change.uid, change.newEmail);
  } catch (err) {
    await pool.query(`UPDATE users SET email = $2 WHERE id = $1`, [change.userId, change.oldEmail]);   // compensation
    throw err;
  }
}