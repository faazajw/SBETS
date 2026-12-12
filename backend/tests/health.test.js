import request from 'supertest';
import pg from 'pg';
import { describe, it, expect, afterAll } from 'vitest';
import { createApp } from '../src/app.js';

const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
afterAll(() => pool.end());

describe('health', () => {
  it('returns ok and can reach the database', async () => {
    const res = await request(createApp({ pool })).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});