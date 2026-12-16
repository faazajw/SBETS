import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, identity, makeAuthedUser, latestLinkToken } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const emailOf = async (id) =>
  (await pool.query(`SELECT email FROM users WHERE id = $1`, [id])).rows[0].email;

describe('profile (REQ-AUTH-10)', () => {
  it('A-29 updates name, time zone and currency', async () => {
    const u = await makeAuthedUser();
    const res = await api().patch('/api/v1/me').set(u.headers)
      .send({ name: 'Faza F', timeZone: 'Asia/Makassar', currency: 'USD' });
    expect(res.status).toBe(200);

    const me = await api().get('/api/v1/me').set(u.headers);
    expect(me.body.user).toMatchObject({ name: 'Faza F', timeZone: 'Asia/Makassar', currency: 'USD' });
  });

  it('A-30 rejects an invalid time zone or currency and changes nothing', async () => {
    const u = await makeAuthedUser();
    const res = await api().patch('/api/v1/me').set(u.headers)
      .send({ timeZone: 'Mars/Base', currency: 'rupiah' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.timeZone).toBeTruthy();
    expect(res.body.error.fields.currency).toBeTruthy();

    const me = await api().get('/api/v1/me').set(u.headers);
    expect(me.body.user).toMatchObject({ timeZone: 'Asia/Jakarta', currency: 'IDR' });
  });

  it('A-31 rejects a weak new password (400) and a wrong current password (401)', async () => {
    const u = await makeAuthedUser();
    const weak = await api().post('/api/v1/me/password').set(u.headers)
      .send({ currentPassword: u.password, newPassword: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.fields.newPassword).toBeTruthy();

    const wrong = await api().post('/api/v1/me/password').set(u.headers)
      .send({ currentPassword: 'Wrong1234', newPassword: 'NewPass123' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(identity.users.get(u.uid).password).toBe(u.password);
  });

  it('A-31 changing the password revokes all sessions and queues a notification', async () => {
    const u = await makeAuthedUser();
    const res = await api().post('/api/v1/me/password').set(u.headers)
      .send({ currentPassword: u.password, newPassword: 'NewPass123' });
    expect(res.status).toBe(200);
    expect(identity.users.get(u.uid).password).toBe('NewPass123');

    const open = await pool.query(
      `SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND revoked_at IS NULL`, [u.id]);
    expect(open.rows[0].n).toBe(0);

    const mail = await pool.query(
      `SELECT recipient_email FROM outbox_messages WHERE template_key = 'password_changed'`);
    expect(mail.rows).toEqual([{ recipient_email: u.email }]);

    const again = await api().get('/api/v1/me').set(u.headers);
    expect(again.status).toBe(401);
  });

  it('A-32 changing the email takes effect only after the new address is confirmed', async () => {
    const u = await makeAuthedUser();
    const res = await api().post('/api/v1/me/email').set(u.headers)
      .send({ newEmail: 'new@example.test', currentPassword: u.password });
    expect(res.status).toBe(200);

    expect(await emailOf(u.id)).toBe(u.email);
    const mail = await pool.query(
      `SELECT recipient_email FROM outbox_messages WHERE template_key = 'email_change'`);
    expect(mail.rows).toEqual([{ recipient_email: 'new@example.test' }]);

    const confirm = await api().post('/api/v1/me/email/confirm')
      .send({ token: await latestLinkToken('email_change') });
    expect(confirm.status).toBe(200);
    expect(await emailOf(u.id)).toBe('new@example.test');
    expect(identity.users.get(u.uid).email).toBe('new@example.test');
  });

  it('A-32 rejects an email that already belongs to another account', async () => {
    const u = await makeAuthedUser();
    await makeAuthedUser({ email: 'other@example.test' });
    const res = await api().post('/api/v1/me/email').set(u.headers)
      .send({ newEmail: 'Other@Example.test', currentPassword: u.password });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('A-32 rejects an email change when the current password is wrong', async () => {
    const u = await makeAuthedUser();
    const res = await api().post('/api/v1/me/email').set(u.headers)
      .send({ newEmail: 'new@example.test', currentPassword: 'Wrong1234' });
    expect(res.status).toBe(401);
    expect(await emailOf(u.id)).toBe(u.email);
  });

  it('A-32 keeps the token and the old email when the identity provider rejects the new email', async () => {
    const u = await makeAuthedUser();
    await api().post('/api/v1/me/email').set(u.headers)
      .send({ newEmail: 'new@example.test', currentPassword: u.password });
    const token = await latestLinkToken('email_change');

    const original = identity.updateEmail;
    identity.updateEmail = async () => {
      throw Object.assign(new Error('exists'), { code: 'auth/email-already-exists' });
    };
    const res = await api().post('/api/v1/me/email/confirm').send({ token });
    identity.updateEmail = original;

    expect(res.status).toBe(409);
    expect(await emailOf(u.id)).toBe(u.email);
    expect((await api().post('/api/v1/me/email/confirm').send({ token })).status).toBe(200);
  });
});