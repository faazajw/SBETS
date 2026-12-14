import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, insertTx, defaultCategory, expenseCategories } from './helpers.js';
import { currentMonthIn, previousMonth, todayIn } from '../src/validation.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const TZ = 'Asia/Jakarta';   // the default time zone of makeUser()
const THIS = currentMonthIn(TZ);
const PREV = previousMonth(THIS);
const NEXT = (() => {
  const [y, m] = THIS.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
})();

const put = (u, month, body) => api().put(`/api/v1/budgets/${month}`).set(u.headers).send(body);
const get = (u, month) => api().get(`/api/v1/budgets/${month}`).set(u.headers);
const copy = (u, month) => api().post(`/api/v1/budgets/${month}/copy-previous`).set(u.headers);
const budgetRows = async (userId, month) =>
  (await pool.query(
    `SELECT * FROM budgets WHERE user_id = $1 AND budget_month = $2`, [userId, `${month}-01`])).rows;
const limitCount = async (userId) =>
  (await pool.query(
    `SELECT count(*)::int AS n FROM budget_category_limits l JOIN budgets b ON b.id = l.budget_id
      WHERE b.user_id = $1`, [userId])).rows[0].n;
const insertBudget = async (userId, month, total) =>
  (await pool.query(
    `INSERT INTO budgets (user_id, budget_month, total_amount) VALUES ($1, $2, $3) RETURNING id`,
    [userId, `${month}-01`, total])).rows[0].id;

describe('budgets (REQ-BUD-01 to 09)', () => {
  it('B-01 creates a budget, and a second PUT for the same month replaces it', async () => {
    const u = await makeUser();
    const first = await put(u, THIS, { totalAmount: '1000000' });
    expect(first.status).toBe(200);
    expect(first.body.budget.overall.limit).toBe('1000000.00');

    expect((await put(u, THIS, { totalAmount: '2000000' })).status).toBe(200);
    const rows = await budgetRows(u.id, THIS);
    expect(rows).toHaveLength(1);
    expect(rows[0].total_amount).toBe('2000000.00');
  });

  it('B-02 rejects an invalid total amount', async () => {
    const u = await makeUser();
    for (const totalAmount of ['0', '-1', 'abc', undefined]) {
      const res = await put(u, THIS, { totalAmount });
      expect(res.status).toBe(400);
      expect(res.body.error.fields.totalAmount).toBeTruthy();
    }
    expect(await budgetRows(u.id, THIS)).toHaveLength(0);
  });

  it('B-03 saves limits for expense categories', async () => {
    const u = await makeUser();
    const [food, transport] = await expenseCategories(2);
    const res = await put(u, THIS, {
      totalAmount: '1000000',
      categoryLimits: [
        { categoryId: food, limitAmount: '400000' },
        { categoryId: transport, limitAmount: '300000' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.warnings).toEqual([]);
    expect(res.body.budget.categories).toHaveLength(2);
    expect(await limitCount(u.id)).toBe(2);
  });

  it('B-03 rejects an income category, a category of another user, and duplicates', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const [food] = await expenseCategories(1);
    const income = await defaultCategory('income');
    const secret = (await pool.query(
      `INSERT INTO categories (user_id, name, type) VALUES ($1, 'Secret', 'expense') RETURNING id`,
      [other.id])).rows[0].id;

    const bad = [
      [{ categoryId: income, limitAmount: '100000' }],
      [{ categoryId: secret, limitAmount: '100000' }],
      [{ categoryId: food, limitAmount: '100000' }, { categoryId: food, limitAmount: '200000' }],
    ];
    for (const categoryLimits of bad) {
      const res = await put(u, THIS, { totalAmount: '1000000', categoryLimits });
      expect(res.status).toBe(400);
      expect(res.body.error.fields.categoryLimits).toBeTruthy();
    }
    expect(await budgetRows(u.id, THIS)).toHaveLength(0);   // nothing was saved
  });

  it('B-04 warns, but still saves, when the limits add up to more than the total', async () => {
    const u = await makeUser();
    const [food, transport] = await expenseCategories(2);
    const res = await put(u, THIS, {
      totalAmount: '1000000',
      categoryLimits: [
        { categoryId: food, limitAmount: '700000' },
        { categoryId: transport, limitAmount: '500000' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.warnings[0].code).toBe('CATEGORY_LIMITS_EXCEED_TOTAL');
    expect(await limitCount(u.id)).toBe(2);
  });

  it('B-05 past months are read-only for PUT and DELETE, but can still be read', async () => {
    const u = await makeUser();
    await insertBudget(u.id, PREV, '500000');

    const changed = await put(u, PREV, { totalAmount: '600000' });
    expect(changed.status).toBe(422);
    expect(changed.body.error.code).toBe('BUDGET_MONTH_READ_ONLY');
    const removed = await api().delete(`/api/v1/budgets/${PREV}`).set(u.headers);
    expect(removed.status).toBe(422);

    expect((await budgetRows(u.id, PREV))[0].total_amount).toBe('500000.00');
    expect((await get(u, PREV)).status).toBe(200);
  });

  it('B-05 the current and the next month can be changed', async () => {
    const u = await makeUser();
    expect((await put(u, THIS, { totalAmount: '1000000' })).status).toBe(200);
    expect((await put(u, NEXT, { totalAmount: '1200000' })).status).toBe(200);
  });

  it('B-05 a month in the wrong format is rejected', async () => {
    const u = await makeUser();
    const put13 = await put(u, '2026-13', { totalAmount: '1000000' });
    expect(put13.status).toBe(400);
    expect(put13.body.error.fields.month).toBeTruthy();
    expect((await get(u, '2026-1')).status).toBe(400);
  });

  it('B-06 deletes a budget together with its limits', async () => {
    const u = await makeUser();
    const [food] = await expenseCategories(1);
    await put(u, THIS, { totalAmount: '1000000', categoryLimits: [{ categoryId: food, limitAmount: '100000' }] });
    expect(await limitCount(u.id)).toBe(1);

    const res = await api().delete(`/api/v1/budgets/${THIS}`).set(u.headers);
    expect(res.status).toBe(204);
    expect(await budgetRows(u.id, THIS)).toHaveLength(0);
    expect(await limitCount(u.id)).toBe(0);

    expect((await api().delete(`/api/v1/budgets/${THIS}`).set(u.headers)).status).toBe(404);
    expect((await get(u, THIS)).status).toBe(404);
  });

  it('B-07 copies the total and the limits of the previous month', async () => {
    const u = await makeUser();
    const [food] = await expenseCategories(1);
    const sourceId = await insertBudget(u.id, PREV, '800000');
    await pool.query(
      `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount) VALUES ($1, $2, 150000)`,
      [sourceId, food]);

    const res = await copy(u, THIS);
    expect(res.status).toBe(200);
    expect(res.body.budget.overall.limit).toBe('800000.00');
    expect(res.body.budget.categories).toHaveLength(1);
    expect(res.body.budget.categories[0]).toMatchObject({ categoryId: food, limit: '150000.00' });
    expect(await budgetRows(u.id, PREV)).toHaveLength(1);   // the source stays untouched
  });

  it('B-07 gives 404 when the previous month has no budget and 422 for a past target', async () => {
    const u = await makeUser();
    expect((await copy(u, THIS)).status).toBe(404);
    const past = await copy(u, PREV);
    expect(past.status).toBe(422);
    expect(past.body.error.code).toBe('BUDGET_MONTH_READ_ONLY');
  });

  it('B-07 overwrites a budget that already exists in the target month', async () => {
    const u = await makeUser();
    await insertBudget(u.id, PREV, '800000');
    await put(u, THIS, { totalAmount: '100000' });
    expect((await copy(u, THIS)).status).toBe(200);
    const rows = await budgetRows(u.id, THIS);
    expect(rows).toHaveLength(1);
    expect(rows[0].total_amount).toBe('800000.00');
  });

  it('B-08 computes spent, remaining and percent for the total and per category', async () => {
    const u = await makeUser();
    const [food, transport] = await expenseCategories(2);
    await put(u, THIS, {
      totalAmount: '1000000',
      categoryLimits: [
        { categoryId: food, limitAmount: '400000' },
        { categoryId: transport, limitAmount: '300000' },
      ],
    });
    const today = todayIn(TZ);
    await insertTx(u.id, food, { amount: '250000', date: today });
    await insertTx(u.id, transport, { amount: '50000', date: today });

    const { overall, categories } = (await get(u, THIS)).body.budget;
    expect(overall).toMatchObject({
      limit: '1000000.00', spent: '300000.00', remaining: '700000.00', percent: '30.0', band: 'green',
    });
    const byId = Object.fromEntries(categories.map((c) => [c.categoryId, c]));
    expect(byId[food]).toMatchObject({ spent: '250000.00', remaining: '150000.00', percent: '62.5' });
    expect(byId[transport]).toMatchObject({ spent: '50000.00', percent: '16.6' });   // rounded down
  });

  it('B-09 ignores income, other months and other users', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const [food] = await expenseCategories(1);
    const income = await defaultCategory('income');
    const today = todayIn(TZ);
    await put(u, THIS, { totalAmount: '1000000' });

    await insertTx(u.id, food, { amount: '100000', date: today });                        // counts
    await insertTx(u.id, income, { type: 'income', amount: '500000', date: today });       // income is ignored
    await insertTx(u.id, food, { amount: '300000', date: `${PREV}-15` });                  // another month is ignored
    await insertTx(other.id, food, { amount: '200000', date: today });                     // another user is ignored

    expect((await get(u, THIS)).body.budget.overall.spent).toBe('100000.00');
  });
});