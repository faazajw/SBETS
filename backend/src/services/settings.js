export async function getSetting(pool, key, fallback) {
  const { rows } = await pool.query(
    `SELECT value FROM system_settings WHERE key = $1`, [key]);
  return rows[0] ? rows[0].value : fallback;
}