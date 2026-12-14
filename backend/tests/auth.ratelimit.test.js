import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool, identity, fakeVerifyToken } from './helpers.js';

afterAll(() => pool.end());

describe('rate limiting on /auth (SDD)', () => {
  it('A-24 returns 429 RATE_LIMITED after too many requests', async () => {
    const app = createApp({ pool, identity, verifyToken: fakeVerifyToken, authRateLimit: 3 });
    const attempt = () =>
      request(app).post('/api/v1/auth/login').send({ email: 'nobody@example.test', password: 'Abcdef12' });

    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});