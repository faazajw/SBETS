import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

initializeApp({ credential: applicationDefault() });
const auth = getAuth();
const key = process.env.FIREBASE_WEB_API_KEY;
const base = 'https://identitytoolkit.googleapis.com/v1/accounts';
const email = `spike-${Date.now()}@example.test`;
const password = 'Spike1234';

async function rest(path, body) {
  const res = await fetch(`${base}:${path}?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data.error));
  return data;
}

const user = await auth.createUser({ email, password });
console.log('1. Firebase user created:', user.uid);

await rest('signInWithPassword', { email, password, returnSecureToken: true });
console.log('2. password verified via REST');

const customToken = await auth.createCustomToken(user.uid);
console.log('3. custom token created');

const session = await rest('signInWithCustomToken', { token: customToken, returnSecureToken: true });
const decoded = await auth.verifyIdToken(session.idToken, true);
console.log('4. ID token valid, uid =', decoded.uid, ', auth_time =', decoded.auth_time);

await auth.deleteUser(user.uid);
console.log('5. spike user deleted. SPIKE SUCCEEDED');