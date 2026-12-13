import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export function createFirebaseIdentity({ webApiKey }) {
  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();
  const base = 'https://identitytoolkit.googleapis.com/v1/accounts';

  async function rest(path, body) {
    const res = await fetch(`${base}:${path}?key=${webApiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json() };
  }

  return {
    async createUser(email, password) {          // returns the uid, or null if the email already exists
      try {
        return (await auth.createUser({ email, password })).uid;
      } catch (e) {
        if (e.code === 'auth/email-already-exists') return null;
        throw e;
      }
    },
    async verifyPassword(email, password) {
      return (await rest('signInWithPassword', { email, password, returnSecureToken: true })).ok;
    },
    createCustomToken: (uid) => auth.createCustomToken(uid),
    setPassword: (uid, password) => auth.updateUser(uid, { password }),
    markEmailVerified: (uid) => auth.updateUser(uid, { emailVerified: true }),
    updateEmail: (uid, email) => auth.updateUser(uid, { email }),
    revokeSessions: (uid) => auth.revokeRefreshTokens(uid),
    deleteUser: (uid) => auth.deleteUser(uid),
    verifyIdToken: (token) => auth.verifyIdToken(token, true),
    verifyIdToken: async (token) => {
  try {
    return await auth.verifyIdToken(token, true);
  } catch (err) {
    console.error("🔥 FIREBASE VERIFY ERROR:", err.message); // Tambahkan ini
    throw err;
  }
},
  };
}