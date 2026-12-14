import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, insertTx, defaultCategory, expenseCategories } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const summary = (u, query) => api().get('/api/v1/reports/summary').query(query).set(u.headers);
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };

describe('GET /reports/summary (REQ-CAT-05)', () => {
  it('S-01 totals the expenses per category, largest first', async () => {
    const u = await makeUser();
    const [food, transport, shop] = await expenseCategories(3);
    await insertTx(u.id, food, { amount: '200000', date: '2026-11-10' });
    await insertTx(u.id, food, { amount: '100000', date: '2026-11-20' });   // food adds up to 300,000
    await insertTx(u.id, transport, { amount: '100000', date: '2026-11-11' });
    await insertTx(u.id, shop, { amount: '100000', date: '2026-11-12' });

    const res = await summary(u, NOVEMBER);
    expect(res.status).toBe(200);
    expect(res.body.totalExpense).toBe('500000.00');
    expect(res.body.byCategory.map((c) => c.total)).toEqual(['300000.00', '100000.00', '100000.00']);
    expect(res.body.byCategory[0].categoryId).toBe(food);
  });

  it('S-02 percent is the share of the total expenses; income, other periods and other users are left out', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const [food, transport, shop] = await expenseCategories(3);
    const income = await defaultCategory('income');
    await insertTx(u.id, food, { amount: '300000', date: '2026-11-10' });
    await insertTx(u.id, transport, { amount: '100000', date: '2026-11-11' });
    await insertTx(u.id, shop, { amount: '100000', date: '2026-11-12' });

    await insertTx(u.id, income, { type: 'income', amount: '900000', date: '2026-11-15' });   // income
    await insertTx(u.id, food, { amount: '70000', date: '2026-10-31' });                      // before the period
    await insertTx(u.id, food, { amount: '70000', date: '2026-12-01' });                      // after the period
    await insertTx(other.id, food, { amount: '999000', date: '2026-11-10' });                 // another user

    const res = await summary(u, NOVEMBER);
    expect(res.body.totalExpense).toBe('500000.00');
    expect(res.body.byCategory.map((c) => c.percent)).toEqual(['60.0', '20.0', '20.0']);
  });

  it('S-03 returns zero totals and an empty list when there are no expenses', async () => {
    const u = await makeUser();
    const res = await summary(u, NOVEMBER);
    expect(res.status).toBe(200);
    expect(res.body.totalExpense).toBe('0.00');
    expect(res.body.byCategory).toEqual([]);
  });

  it('S-03 rejects an invalid or reversed period', async () => {
    const u = await makeUser();
    expect((await summary(u, { from: '2026-02-30', to: '2026-03-01' })).status).toBe(400);
    expect((await summary(u, { from: '2026-11-30', to: '2026-11-01' })).status).toBe(400);
  });
});