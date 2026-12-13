import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const sessionRow = async (userId) =>
  (await pool.query(`SELECT * FROM sessions WHERE user_id = $1`, [userId])).rows[0];

describe('sessions, /me and logout (REQ-AUTH-06, 07, 12)', () => {
  it('A-18 creates a session for a valid token and returns the profile with the role', async () => {
    const u = await makeUser();
    await pool.query(`DELETE FROM sessions WHERE user_id = $1`, [u.id]);   // start without a session

    const res = await api().post('/api/v1/auth/session').set(u.headers);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('user');
    expect(res.body.user.email).toBeTruthy();
    expect(await sessionRow(u.id)).toBeTruthy();
  });

  it('A-18 refuses to create a session for an unverified account', async () => {
    const u = await makeUser({ status: 'pending_verification' });
    const res = await api().post('/api/v1/auth/session').set(u.headers);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_UNVERIFIED');
  });

  it('A-18 GET /me returns the profile of the logged-in user', async () => {
    const u = await makeUser();
    const res = await api().get('/api/v1/me').set(u.headers);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(u.id);
    expect(res.body.user.currency).toBe('IDR');
  });

  it('A-19 rejects requests without a token or with a broken token', async () => {
    const none = await api().get('/api/v1/me');
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('UNAUTHENTICATED');

    const broken = await api().get('/api/v1/me').set('Authorization', 'Bearer garbage');
    expect(broken.status).toBe(401);
    expect(broken.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('A-20 ends the session after 31 minutes of inactivity', async () => {
    const u = await makeUser();
    await pool.query(
      `UPDATE sessions SET last_activity_at = now() - interval '31 minutes' WHERE user_id = $1`, [u.id]);
    const res = await api().get('/api/v1/me').set(u.headers);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('A-20 keeps the session alive at 29 minutes and refreshes the activity time', async () => {
    const u = await makeUser();
    await pool.query(
      `UPDATE sessions SET last_activity_at = now() - interval '29 minutes' WHERE user_id = $1`, [u.id]);
    const res = await api().get('/api/v1/me').set(u.headers);
    expect(res.status).toBe(200);
    const row = await sessionRow(u.id);
    expect(Date.now() - new Date(row.last_activity_at).getTime()).toBeLessThan(60_000);
  });

  it('A-35 logout revokes the session and the same token stops working', async () => {
    const u = await makeUser();
    const out = await api().post('/api/v1/auth/logout').set(u.headers);
    expect(out.status).toBe(204);
    expect((await sessionRow(u.id)).revoked_at).not.toBeNull();

    const again = await api().get('/api/v1/me').set(u.headers);
    expect(again.status).toBe(401);
    expect(again.body.error.code).toBe('SESSION_EXPIRED');
  });
});