import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, insertTx, defaultCategory, expenseCategories } from './helpers.js';
import { todayIn } from '../src/validation.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const GHOST = '00000000-0000-4000-8000-000000000000';   // a valid uuid that does not exist
const rowOf = async (id) =>
  (await pool.query(`SELECT * FROM transactions WHERE id = $1`, [id])).rows[0];

describe('GET, PATCH and DELETE /transactions/:id (REQ-TRX-08 to 10)', () => {
  it('T-17 edits amount, notes and category, and recalculates the balance', async () => {
    const u = await makeUser();
    const [catA, catB] = await expenseCategories(2);
    const id = await insertTx(u.id, catA, { amount: '10000', date: '2026-11-05' });

    const res = await api().patch(`/api/v1/transactions/${id}`).set(u.headers)
      .send({ amount: '99000', notes: 'edited', categoryId: catB });
    expect(res.status).toBe(200);
    expect(res.body.transaction).toMatchObject({ amount: '99000.00', notes: 'edited', categoryId: catB });
    expect(res.body.balance.expense).toBe('99000.00');

    const row = await rowOf(id);
    expect([row.amount, row.notes, row.category_id]).toEqual(['99000.00', 'edited', catB]);
  });

  it('T-18 rejects invalid changes and keeps the old data', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const category = await defaultCategory('expense');
    const secret = (await pool.query(
      `INSERT INTO categories (user_id, name, type) VALUES ($1, 'Secret', 'expense') RETURNING id`,
      [other.id])).rows[0].id;
    const id = await insertTx(u.id, category, { amount: '10000', date: '2026-11-05' });
    const tomorrow = todayIn('Asia/Jakarta', new Date(Date.now() + 86_400_000));

    for (const change of [{ amount: '-5' }, { date: tomorrow }, { categoryId: secret }]) {
      const res = await api().patch(`/api/v1/transactions/${id}`).set(u.headers).send(change);
      expect(res.status).toBe(400);
    }
    const row = await rowOf(id);
    expect([row.amount, row.transaction_date, row.category_id]).toEqual(['10000.00', '2026-11-05', category]);
  });

  it('T-19 deletes a transaction and recalculates the balance', async () => {
    const u = await makeUser();
    const category = await defaultCategory('expense');
    const first = await insertTx(u.id, category, { amount: '10000', date: '2026-11-05' });
    await insertTx(u.id, category, { amount: '20000', date: '2026-11-06' });

    const res = await api().delete(`/api/v1/transactions/${first}`).set(u.headers);
    expect(res.status).toBe(200);
    expect(res.body.balance.expense).toBe('20000.00');
    expect(res.body.budget).toBeNull();

    expect((await api().get(`/api/v1/transactions/${first}`).set(u.headers)).status).toBe(404);
    expect((await api().get('/api/v1/transactions').set(u.headers)).body.totalCount).toBe(1);
  });

  it('T-20 a transaction of another user looks exactly like one that does not exist', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const id = await insertTx(a.id, await defaultCategory('expense'), { amount: '10000', date: '2026-11-05' });
    expect((await api().get(`/api/v1/transactions/${id}`).set(a.headers)).status).toBe(200);   // the owner can read it

    const calls = [
      (target) => api().get(`/api/v1/transactions/${target}`).set(b.headers),
      (target) => api().patch(`/api/v1/transactions/${target}`).set(b.headers).send({ notes: 'hacked' }),
      (target) => api().delete(`/api/v1/transactions/${target}`).set(b.headers),
    ];
    for (const call of calls) {
      const foreign = await call(id);
      const missing = await call(GHOST);
      expect(foreign.status).toBe(404);
      expect(foreign.body).toEqual(missing.body);
    }
    const row = await rowOf(id);
    expect(row).toBeTruthy();
    expect(row.notes).toBeNull();
  });

  it('T-21 an id that is not a uuid gives 404, not 500', async () => {
    const u = await makeUser();
    const get = await api().get('/api/v1/transactions/not-a-uuid').set(u.headers);
    const patch = await api().patch('/api/v1/transactions/not-a-uuid').set(u.headers).send({ notes: 'x' });
    const del = await api().delete('/api/v1/transactions/not-a-uuid').set(u.headers);
    expect([get.status, patch.status, del.status]).toEqual([404, 404, 404]);
  });
});