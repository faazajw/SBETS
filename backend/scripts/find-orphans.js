import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createPool } from '../src/db/pool.js';

initializeApp({ credential: applicationDefault() });
const pool = createPool(process.env.DATABASE_URL);
const known = new Set((await pool.query(`SELECT firebase_uid FROM users`)).rows.map((r) => r.firebase_uid));

const remove = process.argv.includes('--delete');
let pageToken;
do {
  const page = await getAuth().listUsers(1000, pageToken);
  for (const u of page.users) {
    if (known.has(u.uid)) continue;
    console.log(remove ? 'DELETING' : 'ORPHAN', u.uid, u.email);
    if (remove) await getAuth().deleteUser(u.uid);
  }
  pageToken = page.pageToken;
} while (pageToken);
await pool.end();