import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { api, pool, resetDb, makeUser, defaultCategory, insertTx } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

describe('categories', () => {
  it('C-01: new user sees 14 default categories', async () => {
    const u = await makeUser();
    const res = await api().get('/api/v1/categories').set(u.headers);
    expect(res.status).toBe(200);
    expect(res.body.categories).toHaveLength(14);
    expect(res.body.categories.every((c) => c.isDefault === true)).toBe(true);
    expect(res.body.categories.filter((c) => c.type === 'expense')).toHaveLength(9);
    expect(res.body.categories.filter((c) => c.type === 'income')).toHaveLength(5);
  });

  it('C-02: create custom category appears only for its owner', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const res = await api()
      .post('/api/v1/categories')
      .set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });
    expect(res.status).toBe(201);
    expect(res.body.category.name).toBe('Coffee');
    expect(res.body.category.isDefault).toBe(false);

    const mine = await api().get('/api/v1/categories').set(u.headers);
    expect(mine.body.categories.some((c) => c.name === 'Coffee')).toBe(true);

    const theirs = await api().get('/api/v1/categories').set(other.headers);
    expect(theirs.body.categories.some((c) => c.name === 'Coffee')).toBe(false);
  });

  it('C-03: duplicate name (case-insensitive) rejected', async () => {
    const u = await makeUser();
    await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });

    const dup1 = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'coffee', type: 'expense' });
    expect(dup1.status).toBe(409);
    expect(dup1.body.error.code).toBe('CATEGORY_NAME_TAKEN');

    // Clash with a seeded default category name.
    const defId = await defaultCategory('expense');
    const { rows } = await pool.query('SELECT name FROM categories WHERE id = $1', [defId]);
    const dup2 = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: rows[0].name.toLowerCase(), type: 'expense' });
    expect(dup2.status).toBe(409);
    expect(dup2.body.error.code).toBe('CATEGORY_NAME_TAKEN');

    // Same name, different type: allowed.
    const diffType = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'income' });
    expect(diffType.status).toBe(201);
  });

  it('C-04: two users may use the same name', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const ra = await api().post('/api/v1/categories').set(a.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const rb = await api().post('/api/v1/categories').set(b.headers)
      .send({ name: 'Coffee', type: 'expense' });
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
  });

  it('C-05: invalid name or type rejected', async () => {
    const u = await makeUser();

    const empty = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: '   ', type: 'expense' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.fields.name).toBeTruthy();

    const long = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'x'.repeat(51), type: 'expense' });
    expect(long.status).toBe(400);

    const badType = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'transfer' });
    expect(badType.status).toBe(400);
    expect(badType.body.error.fields.type).toBeTruthy();
  });

  it('C-06: rename own custom category', async () => {
    const u = await makeUser();
    const created = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const id = created.body.category.id;

    const res = await api().patch(`/api/v1/categories/${id}`).set(u.headers)
      .send({ name: 'Coffee Latte' });
    expect(res.status).toBe(200);
    expect(res.body.category.name).toBe('Coffee Latte');
  });

  it('C-07: default categories cannot be changed or deleted', async () => {
    const u = await makeUser();
    const defId = await defaultCategory('expense');

    const patch = await api().patch(`/api/v1/categories/${defId}`).set(u.headers)
      .send({ name: 'Hacked' });
    expect(patch.status).toBe(403);
    expect(patch.body.error.code).toBe('FORBIDDEN');

    const del = await api().delete(`/api/v1/categories/${defId}`).set(u.headers);
    expect(del.status).toBe(403);

    const after = await pool.query('SELECT name FROM categories WHERE id = $1', [defId]);
    expect(after.rows[0].name).not.toBe('Hacked');
  });

  it("C-08: another user's category or non-uuid -> 404", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const created = await api().post('/api/v1/categories').set(a.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const id = created.body.category.id;

    const patch = await api().patch(`/api/v1/categories/${id}`).set(b.headers)
      .send({ name: 'Mine now' });
    expect(patch.status).toBe(404);
    expect(patch.body.error.code).toBe('NOT_FOUND');

    const del = await api().delete(`/api/v1/categories/${id}`).set(b.headers);
    expect(del.status).toBe(404);

    const bad = await api().delete('/api/v1/categories/not-a-uuid').set(a.headers);
    expect(bad.status).toBe(404);
  });

  it('C-09: delete unused custom category', async () => {
    const u = await makeUser();
    const created = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const id = created.body.category.id;

    const del = await api().delete(`/api/v1/categories/${id}`).set(u.headers);
    expect(del.status).toBe(204);

    const after = await pool.query('SELECT 1 FROM categories WHERE id = $1', [id]);
    expect(after.rowCount).toBe(0);
  });

  it('C-10: delete used category without replacement -> 422', async () => {
    const u = await makeUser();
    const created = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const id = created.body.category.id;
    await insertTx(u.id, id, { type: 'expense', amount: '10000.00' });

    const del = await api().delete(`/api/v1/categories/${id}`).set(u.headers);
    expect(del.status).toBe(422);
    expect(del.body.error.code).toBe('CATEGORY_REPLACEMENT_REQUIRED');

    const cat = await pool.query('SELECT 1 FROM categories WHERE id = $1', [id]);
    expect(cat.rowCount).toBe(1);
    const tx = await pool.query('SELECT 1 FROM transactions WHERE category_id = $1', [id]);
    expect(tx.rowCount).toBe(1);
  });

  it('C-11: delete used category with replacement moves transactions', async () => {
    const u = await makeUser();
    const created = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const oldId = created.body.category.id;
    const replId = await defaultCategory('expense');
    await insertTx(u.id, oldId, { type: 'expense', amount: '10000.00' });
    await insertTx(u.id, oldId, { type: 'expense', amount: '20000.00' });

    const del = await api()
      .delete(`/api/v1/categories/${oldId}?replacementId=${replId}`)
      .set(u.headers);
    expect(del.status).toBe(204);

    const moved = await pool.query(
      'SELECT count(*)::int AS n FROM transactions WHERE category_id = $1',
      [replId]);
    expect(moved.rows[0].n).toBe(2);
    const gone = await pool.query('SELECT 1 FROM categories WHERE id = $1', [oldId]);
    expect(gone.rowCount).toBe(0);
  });

  it('C-12: invalid replacement -> 400, nothing changes', async () => {
    const u = await makeUser();
    const other = await makeUser();
    const created = await api().post('/api/v1/categories').set(u.headers)
      .send({ name: 'Coffee', type: 'expense' });
    const id = created.body.category.id;
    await insertTx(u.id, id, { type: 'expense', amount: '10000.00' });

    const incomeDef = await defaultCategory('income');
    const otherId = (await api().post('/api/v1/categories').set(other.headers)
      .send({ name: 'Coffee', type: 'expense' })).body.category.id;

    for (const bad of [incomeDef, id, otherId, 'not-a-uuid']) {
      const res = await api()
        .delete(`/api/v1/categories/${id}?replacementId=${bad}`)
        .set(u.headers);
      expect(res.status).toBe(400);
      expect(res.body.error.fields.replacementId).toBeTruthy();
    }

    const still = await pool.query('SELECT 1 FROM categories WHERE id = $1', [id]);
    expect(still.rowCount).toBe(1);
    const tx = await pool.query(
      'SELECT category_id FROM transactions WHERE user_id = $1', [u.id]);
    expect(tx.rows[0].category_id).toBe(id);
  });
});