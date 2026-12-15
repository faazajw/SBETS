import { getAuth, signInWithCustomToken, signOut } from 'firebase/auth';
import { api } from './api.js';

export async function login(email, password) {
  const { customToken } = await api('/auth/login', { method: 'POST', body: { email, password } });
  await signInWithCustomToken(getAuth(), customToken);
  const { user } = await api('/auth/session', { method: 'POST' });   // profile and role
  return user;
}

export async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); }
  finally { await signOut(getAuth()); }   // also clear any data kept in application state
}