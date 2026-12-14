import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, makeUser, insertTx, defaultCategory, expenseCategories } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const list = (u, query = {}) => api().get('/api/v1/transactions').query(query).set(u.headers);

// 45 expenses of 10,000 on consecutive dates, notes 'item 1' to 'item 45'.
async function seed45(u, category) {
  await pool.query(
    `INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, notes)
     SELECT $1, $2, 'expense', 10000, DATE '2026-01-01' + g, 'item ' || g
       FROM generate_series(1, 45) g`, [u.id, category]);
}

describe('GET /transactions (REQ-TRX-06 and 07)', () => {
  it('T-12 pages of 20, newest date first', async () => {
    const u = await makeUser();
    await seed45(u, await defaultCategory('expense'));

    const p1 = await list(u);
    expect(p1.status).toBe(200);
    expect(p1.body.items).toHaveLength(20);
    expect(p1.body.totalCount).toBe(45);
    expect(p1.body.pageSize).toBe(20);
    expect(p1.body.items[0].notes).toBe('item 45');
    const dates = p1.body.items.map((t) => t.date);
    expect([...dates].sort().reverse()).toEqual(dates);

    expect((await list(u, { page: 3 })).body.items).toHaveLength(5);
    expect((await list(u, { page: 4 })).body.items).toHaveLength(0);
  });

  it('T-13 only returns the transactions of the logged-in user', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const category = await defaultCategory('expense');
    await seed45(u, category);
    for (let i = 0; i < 3; i++) await insertTx(other.id, category);

    expect((await list(u)).body.totalCount).toBe(45);
    expect((await list(other)).body.totalCount).toBe(3);
  });

  it('T-14 searches notes and source without caring about case', async () => {
    const u = await makeUser();
    const category = await defaultCategory('expense');
    await insertTx(u.id, category, { notes: 'Lunch at Warung' });
    await pool.query(
      `INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, source)
       VALUES ($1, $2, 'expense', 20000, '2026-11-05', 'Gojek')`, [u.id, category]);

    expect((await list(u, { q: 'lunch' })).body.totalCount).toBe(1);
    expect((await list(u, { q: 'LUNCH' })).body.totalCount).toBe(1);
    expect((await list(u, { q: 'gojek' })).body.totalCount).toBe(1);   // the source is searched too
    expect((await list(u, { q: 'nothing like this' })).body.totalCount).toBe(0);
  });

  it('T-14 treats % and _ as plain text', async () => {
    const u = await makeUser();
    const category = await defaultCategory('expense');
    await insertTx(u.id, category, { notes: '100% cotton shirt' });
    await insertTx(u.id, category, { notes: 'file_name backup' });
    await insertTx(u.id, category, { notes: 'plain note' });

    const percent = await list(u, { q: '%' });
    expect(percent.body.totalCount).toBe(1);
    expect(percent.body.items[0].notes).toBe('100% cotton shirt');
    const underscore = await list(u, { q: '_' });
    expect(underscore.body.totalCount).toBe(1);
    expect(underscore.body.items[0].notes).toBe('file_name backup');
  });

  it('T-15 filters by category, type, date range, amount range and combinations', async () => {
    const u = await makeUser();
    const income = await defaultCategory('income');
    const [catA, catB] = await expenseCategories(2);
    await insertTx(u.id, catA, { amount: '10000', date: '2026-11-05' });
    await insertTx(u.id, catA, { amount: '50000', date: '2026-11-20' });
    await insertTx(u.id, catB, { amount: '30000', date: '2026-11-25' });
    await insertTx(u.id, income, { type: 'income', amount: '1000000', date: '2026-11-10' });

    const count = async (query) => (await list(u, query)).body.totalCount;
    expect(await count({ categoryId: catA })).toBe(2);
    expect(await count({ type: 'income' })).toBe(1);
    expect(await count({ from: '2026-11-15', to: '2026-11-30' })).toBe(2);
    expect(await count({ minAmount: '20000', maxAmount: '60000' })).toBe(2);
    expect(await count({ categoryId: catA, minAmount: '20000' })).toBe(1);   // filters combine
  });

  it('T-15 rejects invalid filters', async () => {
    const u = await makeUser();
    for (const query of [{ type: 'bogus' }, { from: '2026-02-30' }, { page: '0' }, { categoryId: 'x' }]) {
      const res = await list(u, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('T-16 count and totals cover the whole result, not only the current page', async () => {
    const u = await makeUser();
    await seed45(u, await defaultCategory('expense'));
    await insertTx(u.id, await defaultCategory('income'), { type: 'income', amount: '500000', date: '2026-11-01' });

    const page2 = await list(u, { page: 2 });
    expect(page2.body.items).toHaveLength(20);
    expect(page2.body.totalCount).toBe(46);
    expect(page2.body.totals).toEqual({ income: '500000.00', expense: '450000.00' });
  });
});