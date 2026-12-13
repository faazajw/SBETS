import { createFirebaseIdentity } from '../src/infra/identity.js';
import { createPool } from '../src/db/pool.js';

const [email, password] = process.argv.slice(2);
const identity = createFirebaseIdentity({ webApiKey: process.env.FIREBASE_WEB_API_KEY });
const pool = createPool(process.env.DATABASE_URL);
const uid = await identity.createUser(email, password);
await identity.markEmailVerified(uid);
await pool.query(
  `INSERT INTO users (email, firebase_uid, display_name, role, status, currency_code, email_verified_at)
   VALUES ($1, $2, 'Admin', 'admin', 'active', 'IDR', now())`, [email, uid]);
await pool.end();
console.log('admin created:', email);