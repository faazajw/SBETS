import { createApp } from './app.js';
import { createPool } from './db/pool.js';

const pool = createPool(process.env.DATABASE_URL);
createApp({ pool }).listen(3000, () => console.log('API running at http://localhost:3000'));