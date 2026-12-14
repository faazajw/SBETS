import Decimal from 'decimal.js';

export const toApi = (r) => ({
  id: r.id, type: r.type, amount: r.amount, date: r.transaction_date,
  categoryId: r.category_id, paymentMethod: r.payment_method, source: r.source, notes: r.notes,
});

export async function insert(db, userId, t) {
  const { rows } = await db.query(
    `INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, payment_method, source, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [userId, t.categoryId, t.type, t.amount, t.date, t.paymentMethod, t.source, t.notes]);
  return toApi(rows[0]);
}

export async function findById(db, userId, id) {
  const { rows } = await db.query(`SELECT * FROM transactions WHERE id = $1 AND user_id = $2`, [id, userId]);
  return rows[0] ? toApi(rows[0]) : null;
}

export async function update(db, userId, id, t) {
  const { rows } = await db.query(
    `UPDATE transactions
        SET category_id = $3, type = $4, amount = $5, transaction_date = $6,
            payment_method = $7, source = $8, notes = $9, updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, userId, t.categoryId, t.type, t.amount, t.date, t.paymentMethod, t.source, t.notes]);
  return rows[0] ? toApi(rows[0]) : null;
}

export async function remove(db, userId, id) {
  const r = await db.query(`DELETE FROM transactions WHERE id = $1 AND user_id = $2`, [id, userId]);
  return r.rowCount > 0;
}

export async function balance(db, userId) {
  const { rows } = await db.query(
    `SELECT COALESCE(sum(amount) FILTER (WHERE type = 'income'), 0)  AS income,
            COALESCE(sum(amount) FILTER (WHERE type = 'expense'), 0) AS expense
       FROM transactions WHERE user_id = $1`, [userId]);
  const income = new Decimal(rows[0].income);
  const expense = new Decimal(rows[0].expense);
  return { income: income.toFixed(2), expense: expense.toFixed(2), net: income.minus(expense).toFixed(2) };
}

export function buildFilters(userId, f) {
  const where = ['t.user_id = $1'];            // user_id is in every query (REQ-TRX-10)
  const params = [userId];
  const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
  if (f.from) add('t.transaction_date >= ?', f.from);
  if (f.to) add('t.transaction_date <= ?', f.to);
  if (f.type) add('t.type = ?', f.type);
  if (f.categoryId) add('t.category_id = ?', f.categoryId);
  if (f.paymentMethod) add('t.payment_method = ?', f.paymentMethod);
  if (f.minAmount) add('t.amount >= ?', f.minAmount);
  if (f.maxAmount) add('t.amount <= ?', f.maxAmount);
  if (f.q) {
    params.push(f.q);
    const n = `$${params.length}`;
    // position() searches for the text as-is, so % and _ need no escaping
    where.push(`(position(lower(${n}) in lower(coalesce(t.notes, ''))) > 0
              OR position(lower(${n}) in lower(coalesce(t.source, ''))) > 0)`);
  }
  return { where: where.join(' AND '), params };
}

export async function list(db, userId, filters, page) {
  const { where, params } = buildFilters(userId, filters);
  const items = await db.query(
    `SELECT t.*, c.name AS category_name
       FROM transactions t JOIN categories c ON c.id = t.category_id
      WHERE ${where}
      ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC
      LIMIT 20 OFFSET $${params.length + 1}`,
    [...params, (page - 1) * 20]);
  const totals = await db.query(
    `SELECT count(*)::int AS total_count,
            COALESCE(sum(t.amount) FILTER (WHERE t.type = 'income'), 0)  AS income,
            COALESCE(sum(t.amount) FILTER (WHERE t.type = 'expense'), 0) AS expense
       FROM transactions t WHERE ${where}`, params);
  return {
    items: items.rows.map((r) => ({ ...toApi(r), categoryName: r.category_name })),
    page,
    pageSize: 20,
    totalCount: totals.rows[0].total_count,
    totals: {
      income: new Decimal(totals.rows[0].income).toFixed(2),
      expense: new Decimal(totals.rows[0].expense).toFixed(2),
    },
  };
}