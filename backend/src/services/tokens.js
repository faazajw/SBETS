import { randomBytes, createHash } from 'node:crypto';

export const newToken = () => randomBytes(32).toString('base64url');
// Only the hash is stored in the database (64 hex characters, matching the char(64) column).
export const hashToken = (t) => createHash('sha256').update(t).digest('hex');