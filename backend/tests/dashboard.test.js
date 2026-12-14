import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, insertTx, defaultCategory, expenseCategories } from './helpers.js';
import { currentMonthIn } from '../src/validation.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const dashboard = (u, query = {}) => api().get('/api/v1/dashboard').query(query).set(u.headers);

describe('GET /dashboard (REQ-TRX-05)', () => {
  it('D-01 shows the balance and the 5 newest transactions of the user only', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const [food] = await expenseCategories(1);
    const income = await defaultCategory('income');
    await insertTx(a.id, income, { type: 'income', amount: '1000000', date: '2026-11-01' });
    for (let d = 2; d <= 7; d++) {
      await insertTx(a.id, food, { amount: '10000', date: `2026-11-0${d}` });
    }
    await insertTx(b.id, food, { amount: '999000', date: '2026-11-08' });   // must never show up for user a

    const res = await dashboard(a);
    expect(res.status).toBe(200);
    expect(res.body.month).toBe(currentMonthIn('Asia/Jakarta'));
    expect(res.body.balance).toEqual({ income: '1000000.00', expense: '60000.00', net: '940000.00' });
    expect(res.body.recentTransactions).toHaveLength(5);
    expect(res.body.recentTransactions[0].date).toBe('2026-11-07');
    expect(res.body.recentTransactions.every((t) => t.amount !== '999000.00')).toBe(true);
  });

  it('D-01 the budget is null until one is set for the month', async () => {
    const u = await makeUser();
    expect((await dashboard(u)).body.budget).toBeNull();

    const month = currentMonthIn('Asia/Jakarta');
    await api().put(`/api/v1/budgets/${month}`).set(u.headers).send({ totalAmount: '1000000' });
    const res = await dashboard(u);
    expect(res.body.budget.month).toBe(month);
    expect(res.body.budget.overall.limit).toBe('1000000.00');
  });

  it('D-01 rejects a month in the wrong format', async () => {
    const u = await makeUser();
    expect((await dashboard(u, { month: '2026-13' })).status).toBe(400);
  });
});