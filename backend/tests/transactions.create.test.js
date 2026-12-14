import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, defaultCategory } from './helpers.js';
import { todayIn } from '../src/validation.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const TZ = 'Asia/Jakarta';   // the default time zone of makeUser()
const dayOffset = (n) => todayIn(TZ, new Date(Date.now() + n * 86_400_000));
const post = (u, body) => api().post('/api/v1/transactions').set(u.headers).send(body);
const rowsOf = async (userId) =>
  (await pool.query(`SELECT * FROM transactions WHERE user_id = $1`, [userId])).rows;

async function setup() {
  return {
    u: await makeUser(),
    expense: await defaultCategory('expense'),
    income: await defaultCategory('income'),
  };
}

describe('POST /transactions (REQ-TRX-01 to 05)', () => {
  it('T-01 records an income transaction', async () => {
    const { u, income } = await setup();
    const res = await post(u, { type: 'income', categoryId: income, amount: '2500000', date: dayOffset(-1), notes: 'Salary' });
    expect(res.status).toBe(201);
    expect(res.body.transaction).toMatchObject({ type: 'income', amount: '2500000.00', notes: 'Salary' });
    const rows = await rowsOf(u.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe('income');
  });

  it('T-02 records an expense transaction', async () => {
    const { u, expense } = await setup();
    const res = await post(u, { type: 'expense', categoryId: expense, amount: '45000.50', paymentMethod: 'cash' });
    expect(res.status).toBe(201);
    expect(res.body.transaction).toMatchObject({ type: 'expense', amount: '45000.50', paymentMethod: 'cash' });
  });

  it('T-03 reports every missing required field', async () => {
    const { u } = await setup();
    const res = await post(u, { type: 'expense', date: dayOffset(0) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields.amount).toBeTruthy();
    expect(res.body.error.fields.categoryId).toBeTruthy();
    expect(await rowsOf(u.id)).toHaveLength(0);
  });

  it.each(['0', '-5', 'abc', '12.345'])('T-04 rejects the amount %s', async (amount) => {
    const { u, expense } = await setup();
    const res = await post(u, { type: 'expense', categoryId: expense, amount });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.amount).toBeTruthy();
  });

  it.each(['0.01', '999999999999.99'])('T-05 accepts the boundary amount %s', async (amount) => {
    const { u, expense } = await setup();
    const res = await post(u, { type: 'expense', categoryId: expense, amount });
    expect(res.status).toBe(201);
  });

  it('T-06 uses today in the time zone of the user when no date is sent', async () => {
    const { u, expense } = await setup();
    const res = await post(u, { type: 'expense', categoryId: expense, amount: '10000' });
    expect(res.status).toBe(201);
    expect(res.body.transaction.date).toBe(dayOffset(0));
  });

  it('T-07 accepts yesterday and today but rejects tomorrow', async () => {
    const { u, expense } = await setup();
    const body = { type: 'expense', categoryId: expense, amount: '10000' };
    expect((await post(u, { ...body, date: dayOffset(-1) })).status).toBe(201);
    expect((await post(u, { ...body, date: dayOffset(0) })).status).toBe(201);
    const future = await post(u, { ...body, date: dayOffset(1) });
    expect(future.status).toBe(400);
    expect(future.body.error.fields.date).toBeTruthy();
  });

  it.each(['2026-02-30', '12-05-2026'])('T-09 rejects the date %s', async (date) => {
    const { u, expense } = await setup();
    const res = await post(u, { type: 'expense', categoryId: expense, amount: '10000', date });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.date).toBeTruthy();
  });

  it('T-10 rejects a category of another user, an unknown category and a type mismatch', async () => {
    const { u, income } = await setup();
    const other = await makeUser();
    const secret = (await pool.query(
      `INSERT INTO categories (user_id, name, type) VALUES ($1, 'Secret', 'expense') RETURNING id`,
      [other.id])).rows[0].id;

    const cases = [
      { type: 'expense', categoryId: secret },                                   // belongs to another user
      { type: 'expense', categoryId: '00000000-0000-4000-8000-000000000000' },   // does not exist
      { type: 'expense', categoryId: income },                                   // income category, expense type
    ];
    for (const c of cases) {
      const res = await post(u, { ...c, amount: '10000' });
      expect(res.status).toBe(400);
      expect(res.body.error.fields.categoryId).toBeTruthy();
    }
    expect(await rowsOf(u.id)).toHaveLength(0);
  });

  it('T-10 only accepts the payment methods the database allows', async () => {
    const { u, expense } = await setup();
    const body = { type: 'expense', categoryId: expense, amount: '10000' };
    const bad = await post(u, { ...body, paymentMethod: 'bitcoin' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.paymentMethod).toBeTruthy();
    expect((await post(u, { ...body, paymentMethod: 'e_wallet' })).status).toBe(201);
  });

  it('T-11 returns the updated balance in the response', async () => {
    const { u, expense, income } = await setup();
    await post(u, { type: 'income', categoryId: income, amount: '1000000' });
    const res = await post(u, { type: 'expense', categoryId: expense, amount: '250000' });
    expect(res.status).toBe(201);
    expect(res.body.balance).toEqual({ income: '1000000.00', expense: '250000.00', net: '750000.00' });
    expect(res.body.budget).toBeNull();   // no budget for this month yet
  });

  it('T-11 responds in under 2 seconds with 5,000 existing transactions', async () => {
    const { u, expense } = await setup();
    await pool.query(
      `INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, notes)
       SELECT $1, $2, 'expense', (random() * 100000)::numeric(14,2) + 1,
              DATE '2026-01-01' + (g % 300), 'perf ' || g
         FROM generate_series(1, 5000) g`, [u.id, expense]);

    const start = performance.now();
    const res = await post(u, { type: 'expense', categoryId: expense, amount: '10000' });
    const elapsed = performance.now() - start;
    expect(res.status).toBe(201);
    expect(elapsed).toBeLessThan(2000);
  });
});