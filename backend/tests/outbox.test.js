import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { processOnce } from '../src/worker/outbox.js';
import { pool, resetDb } from './helpers.js';
import { register } from '../src/services/authService.js';

// Mock untuk identity service agar tes tidak memanggil Firebase asli
const fakeIdentity = {
  createUser: vi.fn().mockResolvedValue('fake-firebase-uid-123'),
  deleteUser: vi.fn().mockResolvedValue(true)
};

beforeEach(resetDb);
afterAll(() => pool.end());

describe('A-08 Outbox Worker', () => {
  it('should send email, mark as sent, and clear recipient_email', async () => {
    // 1. Daftarkan user (ini akan otomatis membuat baris di tabel outbox_messages)
    const input = {
      email: 'worker-test@example.test',
      password: 'Password123',
      name: 'Worker Tester',
      currency: 'IDR',
      timeZone: 'Asia/Jakarta',
      acceptTerms: true
    };
    await register({ pool, identity: fakeIdentity }, input);

    const mockTransport = {
      sendMail: vi.fn().mockResolvedValue(true)
    };

    await processOnce({ pool, transport: mockTransport });

    expect(mockTransport.sendMail).toHaveBeenCalledTimes(1);
    
    const sendMailArgs = mockTransport.sendMail.mock.calls[0][0];
    expect(sendMailArgs.to).toBe('worker-test@example.test');
    expect(sendMailArgs.text).toContain('/verify-email?token=');

    const { rows } = await pool.query('SELECT * FROM outbox_messages WHERE template_key = $1', ['email_verification']);
    
    expect(rows.length).toBe(1);
    
    expect(rows[0].status).toBe('sent');
    
    expect(rows[0].recipient_email).toBeNull();
  });
});