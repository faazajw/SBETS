import { createApp } from './app.js';
import { createPool } from './db/pool.js';
import { createFirebaseIdentity } from './infra/identity.js';

const pool = createPool(process.env.DATABASE_URL);
const identity = createFirebaseIdentity({ webApiKey: process.env.FIREBASE_WEB_API_KEY });

createApp({ pool, identity, verifyToken: identity.verifyIdToken })
  .listen(3000, () => console.log('API running at http://localhost:3000'));