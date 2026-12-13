import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, identity } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const EMAIL = 'faza@example.test';
const PASSWORD = 'Abcdef12';

// Creates the user in the fake identity provider and in the database.
async function makeUser(status = 'active') {
  const uid = await identity.createUser(EMAIL, PASSWORD);
  await pool.query(
    `INSERT INTO users (email, firebase_uid, display_name, status, currency_code, time_zone,
                        email_verified_at, terms_version, terms_accepted_at)
     VALUES ($1, $2, 'Faza', $3, 'IDR', 'Asia/Jakarta', now(), 'v1', now())`,
    [EMAIL, uid, status]);
}

const login = (email, password) => api().post('/api/v1/auth/login').send({ email, password });

const failedCount = async () =>
  (await pool.query(`SELECT failed_login_count FROM users WHERE email = $1`, [EMAIL])).rows[0]
    .failed_login_count;

describe('POST /auth/login (REQ-AUTH-06 and 08)', () => {
  it('A-14 logs in with correct credentials and returns a custom token', async () => {
    await makeUser();
    const res = await login(EMAIL, PASSWORD);
    expect(res.status).toBe(200);
    expect(typeof res.body.customToken).toBe('string');

    const { rows } = await pool.query(`SELECT last_login_at FROM users WHERE email = $1`, [EMAIL]);
    expect(rows[0].last_login_at).not.toBeNull();
    expect(await failedCount()).toBe(0);
  });

  it('A-15 rejects a wrong password and increases the failed login counter', async () => {
    await makeUser();
    const res = await login(EMAIL, 'Wrong1234');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(await failedCount()).toBe(1);
  });

  it('A-16 returns the same 401 body for an unknown email (no account enumeration)', async () => {
    await makeUser();
    const wrong = await login(EMAIL, 'Wrong1234');
    const unknown = await login('nobody@example.test', PASSWORD);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('A-17 rejects a correct password when the email is not verified yet', async () => {
    await makeUser('pending_verification');
    const res = await login(EMAIL, PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_UNVERIFIED');
  });

  it('A-21 locks the account after 5 consecutive failures', async () => {
    await makeUser();
    for (let i = 0; i < 5; i++) {
      expect((await login(EMAIL, 'Wrong1234')).status).toBe(401);
    }
    const res = await login(EMAIL, PASSWORD);   // correct password, but the account is locked
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('A-22 unlocks once locked_until has passed', async () => {
    await makeUser();
    for (let i = 0; i < 5; i++) await login(EMAIL, 'Wrong1234');
    expect((await login(EMAIL, PASSWORD)).status).toBe(403);

    // Time travel: move the lock into the past instead of waiting 15 minutes
    await pool.query(`UPDATE users SET locked_until = now() - interval '1 minute' WHERE email = $1`, [EMAIL]);

    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    expect(await failedCount()).toBe(0);
    // One more wrong password must not lock the account again immediately
    expect((await login(EMAIL, 'Wrong1234')).status).toBe(401);
  });

  it('A-23 a successful login resets the failed counter (only consecutive failures count)', async () => {
    await makeUser();
    for (let i = 0; i < 3; i++) await login(EMAIL, 'Wrong1234');
    expect(await failedCount()).toBe(3);
    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    expect(await failedCount()).toBe(0);
  });
});