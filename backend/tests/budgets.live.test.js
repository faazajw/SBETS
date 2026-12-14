import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, insertTx, expenseCategories } from './helpers.js';
import { currentMonthIn, todayIn } from '../src/validation.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const THIS = currentMonthIn('Asia/Jakarta');
const setBudget = (u, total) =>
  api().put(`/api/v1/budgets/${THIS}`).set(u.headers).send({ totalAmount: total });
const addExpense = (u, categoryId, amount) =>
  api().post('/api/v1/transactions').set(u.headers).send({ type: 'expense', categoryId, amount });

describe('the budget follows the transactions (REQ-BUD-07 and 08)', () => {
  it('B-11 updates after a transaction is created, edited and deleted', async () => {
    const u = await makeUser();
    const [food] = await expenseCategories(1);
    await setBudget(u, '100000');

    const created = await addExpense(u, food, '85000');
    expect(created.status).toBe(201);
    expect(created.body.budget.overall).toMatchObject({
      spent: '85000.00', percent: '85.0', band: 'yellow', label: 'Approaching limit',
    });
    const id = created.body.transaction.id;

    const edited = await api().patch(`/api/v1/transactions/${id}`).set(u.headers).send({ amount: '100000' });
    expect(edited.status).toBe(200);
    expect(edited.body.budget.overall).toMatchObject({ spent: '100000.00', band: 'red' });

    const deleted = await api().delete(`/api/v1/transactions/${id}`).set(u.headers);
    expect(deleted.status).toBe(200);
    expect(deleted.body.budget.overall).toMatchObject({ spent: '0.00', band: 'green' });

    const read = await api().get(`/api/v1/budgets/${THIS}`).set(u.headers);
    expect(read.body.budget.overall.spent).toBe('0.00');
  });

  it('B-11 responds in under 2 seconds with 5,000 existing transactions', async () => {
    const u = await makeUser();
    const [food] = await expenseCategories(1);
    await setBudget(u, '100000');
    await pool.query(
      `INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, notes)
       SELECT $1, $2, 'expense', (random() * 100000)::numeric(14,2) + 1,
              DATE '2026-01-01' + (g % 300), 'perf ' || g
         FROM generate_series(1, 5000) g`, [u.id, food]);

    const start = performance.now();
    const res = await addExpense(u, food, '10000');
    const elapsed = performance.now() - start;
    expect(res.status).toBe(201);
    expect(res.body.budget).not.toBeNull();
    expect(elapsed).toBeLessThan(2000);
  });

  it('B-12 still saves a transaction that exceeds the budget, and shows by how much', async () => {
    const u = await makeUser();
    const [food] = await expenseCategories(1);
    await setBudget(u, '100000');
    await insertTx(u.id, food, { amount: '90000', date: todayIn('Asia/Jakarta') });

    const res = await addExpense(u, food, '50000');
    expect(res.status).toBe(201);   // it is not blocked
    expect(res.body.budget.overall).toMatchObject({ spent: '140000.00', overBudget: '40000.00', band: 'red' });
  });
});