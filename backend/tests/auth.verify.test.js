import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, identity } from './helpers.js';
import { hashToken } from '../src/services/tokens.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const EMAIL = 'faza@example.test';

async function registerPending() {
  const res = await api().post('/api/v1/auth/register').send({
    name: 'Faza', email: EMAIL, password: 'Abcdef12',
    currency: 'IDR', timeZone: 'Asia/Jakarta', acceptTerms: true,
  });
  expect(res.status).toBe(201);
  return latestToken();
}

async function latestToken() {
  const { rows } = await pool.query(
    `SELECT payload FROM outbox_messages ORDER BY created_at DESC LIMIT 1`);
  return rows[0].payload.link.split('token=')[1];
}

const verify = (token) => api().post('/api/v1/auth/verify-email').send({ token });
const userRow = async () =>
  (await pool.query(`SELECT * FROM users WHERE email = $1`, [EMAIL])).rows[0];

describe('email verification', () => {
  it('A-09 a valid token activates the account', async () => {
    const token = await registerPending();
    const res = await verify(token);
    expect(res.status).toBe(200);

    const user = await userRow();
    expect(user.status).toBe('active');
    expect(user.email_verified_at).not.toBeNull();
    expect(identity.users.get(user.firebase_uid).emailVerified).toBe(true);
  });

  it('A-10 an expired token is rejected and the account stays pending', async () => {
    const token = await registerPending();
    await pool.query(
      `UPDATE email_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = $1`,
      [hashToken(token)]);

    const res = await verify(token);
    expect(res.status).toBe(400);
    expect(res.body.error.fields.token).toBeTruthy();
    expect((await userRow()).status).toBe('pending_verification');
  });

  it('A-11 a token cannot be used twice', async () => {
    const token = await registerPending();
    expect((await verify(token)).status).toBe(200);
    expect((await verify(token)).status).toBe(400);
  });

  it('A-12 resend invalidates the old token and sends a new one', async () => {
    const oldToken = await registerPending();
    const res = await api().post('/api/v1/auth/resend-verification').send({ email: EMAIL });
    expect(res.status).toBe(200);

    const count = await pool.query(`SELECT count(*)::int AS n FROM outbox_messages`);
    expect(count.rows[0].n).toBe(2);

    expect((await verify(oldToken)).status).toBe(400);
    expect((await verify(await latestToken())).status).toBe(200);
  });

  it('A-13 resend for an unknown email responds the same and sends nothing', async () => {
    await registerPending();
    const known = await api().post('/api/v1/auth/resend-verification').send({ email: EMAIL });
    const unknown = await api().post('/api/v1/auth/resend-verification').send({ email: 'nobody@example.test' });

    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    const count = await pool.query(`SELECT count(*)::int AS n FROM outbox_messages`);
    expect(count.rows[0].n).toBe(2);   // only the registration email and the one resend for the known user
  });
});