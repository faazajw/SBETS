import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Field from '../components/Field.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState({ message: '', code: '' });
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError({ message: '', code: '' });
    setInfo('');
    try {
      const profile = await login(form.email, form.password);
      navigate(profile.role === 'admin' ? '/admin' : '/dashboard');   // REQ-AUTH-13
    } catch (err) {
      setError({ message: err.message, code: err.code ?? '' });
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    const res = await api('/auth/resend-verification', { method: 'POST', body: { email: form.email } });
    setInfo(res.message);
  }

  return (
    <form className='narrow card' onSubmit={submit}>
      <h1>Log in</h1>
      {params.get('expired') && <p className='warning'>Your session expired. Please log in again.</p>}
      {error.message && <p className='error' role='alert'>{error.message}</p>}
      {error.code === 'ACCOUNT_UNVERIFIED' && (
        <p><button type='button' onClick={resend}>Resend verification email</button></p>
      )}
      {info && <p className='success'>{info}</p>}
      <Field label='Email'>
        <input type='email' value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </Field>
      <Field label='Password'>
        <input type='password' value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
      </Field>
      <button className='primary' disabled={busy}>Log in</button>
      <p><Link to='/forgot-password'>Forgot your password?</Link></p>
      <p>New here? <Link to='/register'>Create an account</Link></p>
    </form>
  );
}