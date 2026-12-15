import { getAuth, signOut } from 'firebase/auth';
import './firebase.js';

export async function api(path, { method = 'GET', body, query } = {}) {
  const user = getAuth().currentUser;
  const token = user ? await user.getIdToken() : null;

  const params = new URLSearchParams(
    Object.entries(query ?? {}).filter(([, v]) => v !== '' && v != null));
  const qs = params.toString() ? `?${params.toString()}` : '';

  const res = await fetch(`/api/v1${path}${qs}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json();

  if (!res.ok) {
    if (data?.error?.code === 'SESSION_EXPIRED') {
      await signOut(getAuth());
      window.location.assign('/login?expired=1');
    }
    throw Object.assign(new Error(data?.error?.message ?? 'Request failed'), {
      status: res.status, ...data?.error,
    });
  }
  return data;
}