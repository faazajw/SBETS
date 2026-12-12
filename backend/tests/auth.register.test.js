import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { api, pool, resetDb, identity } from './helpers.js';

beforeEach(resetDb);
afterAll(() => pool.end());

const valid = () => ({
  name: 'Faza',
  email: 'faza@example.test',
  password: 'Abcdef12',
  currency: 'IDR',
  timeZone: 'Asia/Jakarta',
  acceptTerms: true,
});

const register = (overrides = {}) =>
  api().post('/api/v1/auth/register').send({ ...valid(), ...overrides });

describe('POST /auth/register', () => {
  it('A-01 registers a valid user as pending_verification', async () => {
    const res = await register();
    expect(res.status).toBe(201);

    const { rows } = await pool.query(
      `SELECT status, firebase_uid FROM users WHERE email = $1`, ['faza@example.test']);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('pending_verification');
    expect(identity.users.has(rows[0].firebase_uid)).toBe(true);

    const outbox = await pool.query(`SELECT template_key, status FROM outbox_messages`);
    expect(outbox.rows).toEqual([{ template_key: 'email_verification', status: 'pending' }]);
  });

  it('A-02 rejects a malformed email', async () => {
    const res = await register({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields.email).toBeTruthy();
  });

  it('A-03a rejects an email already known to the identity provider', async () => {
    await register();
    const res = await register({ name: 'Someone else' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM users`);
    expect(rows[0].n).toBe(1);
  });

  it('A-03b rejects an email that differs only by case and leaves no orphan identity user', async () => {
    await register({ email: 'Faza@Example.test' });
    const before = identity.users.size;
    const res = await register({ email: 'faza@example.test' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(identity.users.size).toBe(before);   // the compensation step deleted it
  });

  it.each([
    ['A-04 only 7 characters', 'Abcde12'],
    ['A-05a no uppercase letter', 'abcdef12'],
    ['A-05b no lowercase letter', 'ABCDEF12'],
    ['A-05c no digit', 'Abcdefgh'],
  ])('%s is rejected', async (_name, password) => {
    const res = await register({ password });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.password).toBeTruthy();
  });

  it('A-06 accepts a password of exactly 8 characters', async () => {
    const res = await register({ password: 'Abcdef12' });
    expect(res.status).toBe(201);
  });

  it('A-07 never stores or returns the password', async () => {
    const res = await register({ password: 'Abcdef12' });
    expect(JSON.stringify(res.body)).not.toContain('Abcdef12');

    const cols = await pool.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'users' AND column_name ILIKE '%pass%'`);
    expect(cols.rows).toHaveLength(0);

    const { rows } = await pool.query(`SELECT row_to_json(u)::text AS j FROM users u`);
    expect(rows[0].j).not.toContain('Abcdef12');
  });
});