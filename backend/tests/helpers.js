import request from 'supertest';
import pg from 'pg';
import { createApp } from '../src/app.js';

// Keep DATE columns as 'YYYY-MM-DD' text so they do not shift with the time zone.
pg.types.setTypeParser(1082, (v) => v);
export const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });

// A header of 'Bearer test:<uid>:<authTime>' is treated as a valid token.
export const fakeVerifyToken = async (token) => {
  const [prefix, uid, authTime] = token.split(':');
  if (prefix !== 'test') throw new Error('invalid token');
  return { uid, auth_time: Number(authTime) };
};

// In-memory stand-in for Firebase.
export function fakeIdentity() {
  const users = new Map(); // uid -> { email, password, emailVerified }
  let n = 0;
  return {
    users,
    async createUser(email, password) {
      if ([...users.values()].some((u) => u.email === email)) return null;
      const uid = `fake-${++n}`;
      users.set(uid, { email, password, emailVerified: false });
      return uid;
    },
    async verifyPassword(email, password) {
      return [...users.values()].some((u) => u.email === email && u.password === password);
    },
    async createCustomToken(uid) { return `custom-${uid}`; },
    async setPassword(uid, password) { users.get(uid).password = password; },
    async markEmailVerified(uid) { users.get(uid).emailVerified = true; },
    async updateEmail(uid, email) { users.get(uid).email = email; },
    async revokeSessions() {},
    async deleteUser(uid) { users.delete(uid); },
  };
}

export const identity = fakeIdentity();
export const app = createApp({ pool, identity, verifyToken: fakeVerifyToken, authRateLimit: 1000 });
export const api = () => request(app);

// Deletion order is safe for foreign keys. Default categories (user_id NULL) are not deleted.
export async function resetDb() {
  identity.users.clear();   // reset the in-memory Firebase fake
  await pool.query(`DELETE FROM transactions`);
  await pool.query(`DELETE FROM budgets`);
  await pool.query(`DELETE FROM outbox_messages`);
  await pool.query(`DELETE FROM users WHERE role = 'user'`);
}

let counter = 0;
export async function makeUser({ status = 'active', currency = 'IDR', timeZone = 'Asia/Jakarta' } = {}) {
  counter += 1;
  const uid = `test-uid-${Date.now()}-${counter}`;
  const { rows } = await pool.query(
    `INSERT INTO users (email, firebase_uid, display_name, status, currency_code, time_zone,
                        email_verified_at, terms_version, terms_accepted_at)
     VALUES ($1, $2, 'Tester', $3, $4, $5, now(), 'v1', now()) RETURNING id`,
    [`u${counter}-${Date.now()}@example.test`, uid, status, currency, timeZone]
  );
  const authTime = Math.floor(Date.now() / 1000);
  await pool.query(`INSERT INTO sessions (user_id, auth_time) VALUES ($1, $2)`, [rows[0].id, authTime]);
  return { id: rows[0].id, headers: { Authorization: `Bearer test:${uid}:${authTime}` } };
}

// Direct SQL helpers, used by the Category, Transaction, and Budget tests later.
export async function insertTx(userId, categoryId, { type = 'expense', amount = '10000.00', date = '2026-12-01', notes = null } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, notes)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [userId, categoryId, type, amount, date, notes]);
  return rows[0].id;
}

export async function defaultCategory(type = 'expense', name = null) {
  const { rows } = await pool.query(
    `SELECT id FROM categories
      WHERE user_id IS NULL AND type = $1 AND ($2::text IS NULL OR name = $2)
      ORDER BY name LIMIT 1`, [type, name]);
  return rows[0].id;
}

// A user that exists in the database, in the fake identity provider, and has an open session.
export async function makeAuthedUser({ email = 'faza@example.test', password = 'Abcdef12', status = 'active' } = {}) {
  const uid = await identity.createUser(email, password);
  const { rows } = await pool.query(
    `INSERT INTO users (email, firebase_uid, display_name, status, currency_code, time_zone,
                        email_verified_at, terms_version, terms_accepted_at)
     VALUES ($1, $2, 'Faza', $3, 'IDR', 'Asia/Jakarta', now(), 'v1', now()) RETURNING id`,
    [email, uid, status]);
  const authTime = Math.floor(Date.now() / 1000);
  await pool.query(`INSERT INTO sessions (user_id, auth_time) VALUES ($1, $2)`, [rows[0].id, authTime]);
  return { id: rows[0].id, uid, email, password, headers: { Authorization: `Bearer test:${uid}:${authTime}` } };
}

// The raw token from the newest outbox email of a template (the token is part of the emailed link).
export async function latestLinkToken(template) {
  const { rows } = await pool.query(
    `SELECT payload FROM outbox_messages WHERE template_key = $1 ORDER BY created_at DESC LIMIT 1`, [template]);
  return rows[0].payload.link.split('token=')[1];
}

// The ids of the first n default expense categories (ordered by name).
export async function expenseCategories(n = 2) {
  const { rows } = await pool.query(
    `SELECT id FROM categories WHERE user_id IS NULL AND type = 'expense' ORDER BY name LIMIT $1`, [n]);
  return rows.map((r) => r.id);
}