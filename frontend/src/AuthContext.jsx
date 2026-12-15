import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { getAuth, onAuthStateChanged, signInWithCustomToken, signOut } from 'firebase/auth';
import './firebase.js';
import { api } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const busy = useRef(false);   // true while login() runs, so the listener does not interfere

  // Restore the login after a page refresh (Firebase keeps the sign-in, the server keeps the session).
  useEffect(() => {
    return onAuthStateChanged(getAuth(), async (fbUser) => {
      if (busy.current) return;
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }
      try {
        const { user: profile } = await api('/me');
        setUser(profile);
      } catch {
        await signOut(getAuth());
        setUser(null);
      }
      setLoading(false);
    });
  }, []);

  async function login(email, password) {
    busy.current = true;
    try {
      const { customToken } = await api('/auth/login', { method: 'POST', body: { email, password } });
      await signInWithCustomToken(getAuth(), customToken);
      const { user: profile } = await api('/auth/session', { method: 'POST' });   // creates the SBETS session
      setUser(profile);
      return profile;
    } finally {
      busy.current = false;
    }
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      await signOut(getAuth());   // also clears the state kept by the app
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}