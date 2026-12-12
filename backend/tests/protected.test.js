import { it, expect, afterAll } from 'vitest';
import { api, pool } from './helpers.js';

afterAll(() => pool.end());

const protectedRoutes = [
  ['get', '/api/v1/me'],
  ['get', '/api/v1/categories'],
  ['get', '/api/v1/transactions'],
  ['get', '/api/v1/dashboard'],
  ['get', '/api/v1/budgets/2026-12'],
  ['get', '/api/v1/reports/summary'],
  ['post', '/api/v1/auth/logout'],
];

it.each(protectedRoutes)('%s %s without a token returns 401', async (method, path) => {
  const res = await api()[method](path);
  expect(res.status).toBe(401);
  expect(res.body.error.code).toBe('UNAUTHENTICATED');
});