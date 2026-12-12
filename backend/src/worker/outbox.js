import nodemailer from 'nodemailer';
import { createPool } from '../db/pool.js';

const DELAYS_MIN = [1, 5, 15];   // retry delays in minutes; can be read from system_settings later
const MAX_RETRIES = 3;
const render = (tpl, data) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => data[k] ?? '');

export async function processOnce({ pool, transport }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT m.*, t.subject_template, t.body_template
         FROM outbox_messages m JOIN notification_templates t USING (template_key)
        WHERE m.channel = 'email' AND m.status = 'pending' AND m.next_attempt_at <= now()
        ORDER BY m.created_at LIMIT 10
        FOR UPDATE OF m SKIP LOCKED`);
    for (const m of rows) {
      try {
        await transport.sendMail({
          from: 'SBETS <no-reply@sbets.local>',
          to: m.recipient_email,
          subject: render(m.subject_template ?? '', m.payload),
          text: render(m.body_template, m.payload),
        });
        await client.query(
          `UPDATE outbox_messages SET status = 'sent', sent_at = now(), recipient_email = NULL WHERE id = $1`,
          [m.id]);
      } catch (err) {
        const attempts = m.attempt_count + 1;
        const failed = attempts >= MAX_RETRIES;
        await client.query(
          `UPDATE outbox_messages
              SET attempt_count = $2, last_error = $3, status = $4,
                  next_attempt_at = now() + make_interval(mins => $5::int)
            WHERE id = $1`,
          [m.id, attempts, String(err.message).slice(0, 500), failed ? 'failed' : 'pending',
           DELAYS_MIN[Math.min(attempts - 1, DELAYS_MIN.length - 1)]]);
      }
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.endsWith('outbox.js')) {   // only runs when executed directly
  const pool = createPool(process.env.DATABASE_URL);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
  });
  setInterval(() => processOnce({ pool, transport }).catch(console.error), 5000);
}