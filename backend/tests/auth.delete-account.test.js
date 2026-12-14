import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, identity, makeAuthedUser, insertTx } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const count = async (table, column, id) =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`, [id])).rows[0].n;

const del = (u, body) => api().delete('/api/v1/me').set(u.headers).send(body);

describe('delete account (REQ-AUTH-11)', () => {
  it('A-33 a wrong password is rejected and all data is kept', async () => {
    const u = await makeAuthedUser();
    const res = await del(u, { password: 'Wrong1234', confirm: true });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(await count('users', 'id', u.id)).toBe(1);
    expect(identity.users.has(u.uid)).toBe(true);
  });

  it('A-33 explicit confirmation is required', async () => {
    const u = await makeAuthedUser();
    const res = await del(u, { password: u.password });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.confirm).toBeTruthy();
    expect(await count('users', 'id', u.id)).toBe(1);
  });

  it('A-34 deletes the account and all associated data', async () => {
    const u = await makeAuthedUser();
    const category = (await pool.query(
      `INSERT INTO categories (user_id, name, type) VALUES ($1, 'My category', 'expense') RETURNING id`,
      [u.id])).rows[0].id;
    await insertTx(u.id, category, { date: '2026-11-05' });
    await pool.query(
      `INSERT INTO budgets (user_id, budget_month, total_amount) VALUES ($1, '2026-12-01', 100000)`, [u.id]);

    const res = await del(u, { password: u.password, confirm: true });
    expect(res.status).toBe(204);

    expect(await count('users', 'id', u.id)).toBe(0);
    expect(await count('transactions', 'user_id', u.id)).toBe(0);
    expect(await count('budgets', 'user_id', u.id)).toBe(0);
    expect(await count('categories', 'user_id', u.id)).toBe(0);
    expect(await count('sessions', 'user_id', u.id)).toBe(0);
    expect(identity.users.has(u.uid)).toBe(false);

    const mail = await pool.query(
      `SELECT recipient_email, user_id FROM outbox_messages WHERE template_key = 'account_deleted'`);
    expect(mail.rows).toEqual([{ recipient_email: u.email, user_id: null }]);

    const again = await api().get('/api/v1/me').set(u.headers);   // the old token no longer works
    expect(again.status).toBe(401);
  });
});