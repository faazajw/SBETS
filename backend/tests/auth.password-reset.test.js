import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, identity, makeAuthedUser, latestLinkToken } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const forgot = (email) => api().post('/api/v1/auth/password/forgot').send({ email });
const reset = (token, newPassword) =>
  api().post('/api/v1/auth/password/reset').send({ token, newPassword });
const openSessions = async (userId) =>
  (await pool.query(
    `SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND revoked_at IS NULL`, [userId])).rows[0].n;

describe('forgot and reset password (REQ-AUTH-09)', () => {
  it('A-25 responds the same for known and unknown emails and queues one email', async () => {
    const u = await makeAuthedUser();
    const known = await forgot(u.email);
    const unknown = await forgot('nobody@example.test');
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);

    const mail = await pool.query(
      `SELECT recipient_email FROM outbox_messages WHERE template_key = 'password_reset'`);
    expect(mail.rows).toEqual([{ recipient_email: u.email }]);
  });

  it('A-25 the reset token is valid for 30 minutes', async () => {
    const u = await makeAuthedUser();
    await forgot(u.email);
    const { rows } = await pool.query(
      `SELECT EXTRACT(EPOCH FROM (expires_at - now())) AS seconds
         FROM email_tokens WHERE purpose = 'password_reset'`);
    expect(Number(rows[0].seconds)).toBeGreaterThan(29 * 60);
    expect(Number(rows[0].seconds)).toBeLessThanOrEqual(30 * 60);
  });

  it('A-26 a valid token changes the password, revokes sessions and clears the lock', async () => {
    const u = await makeAuthedUser();
    await pool.query(
      `UPDATE users SET failed_login_count = 5, locked_until = now() + interval '10 minutes' WHERE id = $1`,
      [u.id]);
    await forgot(u.email);

    const res = await reset(await latestLinkToken('password_reset'), 'NewPass123');
    expect(res.status).toBe(200);
    expect(identity.users.get(u.uid).password).toBe('NewPass123');
    expect(await openSessions(u.id)).toBe(0);

    const user = (await pool.query(
      `SELECT failed_login_count, locked_until FROM users WHERE id = $1`, [u.id])).rows[0];
    expect(user.failed_login_count).toBe(0);
    expect(user.locked_until).toBeNull();

    const login = (password) => api().post('/api/v1/auth/login').send({ email: u.email, password });
    expect((await login('NewPass123')).status).toBe(200);   // the new password works
    expect((await login(u.password)).status).toBe(401);     // the old one does not
  });

  it('A-27 rejects an expired token and a token that was already used', async () => {
    const u = await makeAuthedUser();
    await forgot(u.email);
    const expired = await latestLinkToken('password_reset');
    await pool.query(
      `UPDATE email_tokens SET expires_at = now() - interval '1 minute' WHERE purpose = 'password_reset'`);
    expect((await reset(expired, 'NewPass123')).status).toBe(400);

    await forgot(u.email);
    const fresh = await latestLinkToken('password_reset');
    expect((await reset(fresh, 'NewPass123')).status).toBe(200);
    expect((await reset(fresh, 'Another123')).status).toBe(400);   // single use
  });

  it('A-28 a weak new password is rejected and the token stays usable', async () => {
    const u = await makeAuthedUser();
    await forgot(u.email);
    const token = await latestLinkToken('password_reset');

    const weak = await reset(token, 'short');
    expect(weak.status).toBe(400);
    expect(weak.body.error.fields.newPassword).toBeTruthy();
    expect((await reset(token, 'NewPass123')).status).toBe(200);
  });
});