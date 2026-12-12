export async function listVisible(db, userId) {
  const { rows } = await db.query(
    `SELECT id, name, type, icon, (user_id IS NULL) AS is_default
       FROM categories
      WHERE is_active AND (user_id IS NULL OR user_id = $1)
      ORDER BY type, (user_id IS NULL) DESC, name`,
    [userId]);
  return rows;
}

export async function findVisible(db, userId, id) {
  const { rows } = await db.query(
    `SELECT * FROM categories
      WHERE id = $2 AND (user_id IS NULL OR user_id = $1)`,
    [userId, id]);
  return rows[0] ?? null;
}

export async function findVisibleByName(db, userId, name, type, excludeId = null) {
  const { rows } = await db.query(
    `SELECT id, user_id FROM categories
      WHERE lower(name) = lower($2) AND type = $3
        AND (user_id IS NULL OR user_id = $1)
        AND ($4::uuid IS NULL OR id <> $4)`,
    [userId, name, type, excludeId]);
  return rows[0] ?? null;
}

export async function insert(db, userId, { name, type, icon }) {
  const { rows } = await db.query(
    `INSERT INTO categories (user_id, name, type, icon)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [userId, name, type, icon ?? null]);
  return rows[0];
}

export async function rename(db, userId, id, name) {
  const { rows } = await db.query(
    `UPDATE categories SET name = $3, updated_at = now()
      WHERE id = $2 AND user_id = $1 RETURNING *`,
    [userId, id, name]);
  return rows[0];
}

export async function countTransactions(db, userId, categoryId) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM transactions
      WHERE user_id = $1 AND category_id = $2`,
    [userId, categoryId]);
  return rows[0].n;
}

export async function reassignTransactions(db, userId, fromId, toId) {
  await db.query(
    `UPDATE transactions SET category_id = $3, updated_at = now()
      WHERE user_id = $1 AND category_id = $2`,
    [userId, fromId, toId]);
}

export async function remove(db, userId, id) {
  const { rowCount } = await db.query(
    `DELETE FROM categories WHERE id = $2 AND user_id = $1`,
    [userId, id]);
  return rowCount;
}