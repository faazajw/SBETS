import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAuth, signOut } from 'firebase/auth';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Field from '../components/Field.jsx';
import { CURRENCIES } from '../lib.js';

const ZONES = Intl.supportedValuesOf('timeZone');

function ProfileForm() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ name: user.name, timeZone: user.timeZone, currency: user.currency });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage('');
    try {
      const res = await api('/me', { method: 'PATCH', body: form });
      setUser(res.user);
      setMessage('Profile saved.');
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    }
  }

  return (
    <form className='card' onSubmit={submit}>
      <h2>Profile details</h2>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      <Field label='Name' error={errors.name}>
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label='Time zone' error={errors.timeZone}>
        <select value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })}>
          {ZONES.map((z) => <option key={z}>{z}</option>)}
        </select>
      </Field>
      <Field label='Currency' error={errors.currency}>
        <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <button className='primary'>Save profile</button>
      {message && <p className='success'>{message}</p>}
    </form>
  );
}

function PasswordForm() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState({});

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    try {
      await api('/me/password', { method: 'POST', body: form });
      await signOut(getAuth());   // the server revoked all sessions, so log in again
      setUser(null);
      navigate('/login');
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    }
  }

  return (
    <form className='card' onSubmit={submit}>
      <h2>Change password</h2>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      <Field label='Current password'>
        <input type='password' value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
      </Field>
      <Field label='New password' error={errors.newPassword}>
        <input type='password' value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
      </Field>
      <button className='primary'>Update password</button>
    </form>
  );
}

function EmailForm() {
  const [form, setForm] = useState({ newEmail: '', currentPassword: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage('');
    try {
      const res = await api('/me/email', { method: 'POST', body: form });
      setMessage(res.message);
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    }
  }

  return (
    <form className='card' onSubmit={submit}>
      <h2>Change email address</h2>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      <Field label='New email' error={errors.newEmail}>
        <input type='email' value={form.newEmail} onChange={(e) => setForm({ ...form, newEmail: e.target.value })} />
      </Field>
      <Field label='Confirm with your password'>
        <input type='password' value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
      </Field>
      <button className='primary'>Send confirmation link</button>
      {message && <p className='success'>{message}</p>}
    </form>
  );
}

function DeleteForm() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [errors, setErrors] = useState({});

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    try {
      await api('/me', { method: 'DELETE', body: { password, confirm } });
      await signOut(getAuth());
      setUser(null);
      navigate('/register');
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    }
  }

  return (
    <form className='card' onSubmit={submit}>
      <h2>Delete account</h2>
      <p>This permanently deletes your account and all your data.</p>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      <Field label='Password'>
        <input type='password' value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label='I understand this cannot be undone' inline error={errors.confirm}>
        <input type='checkbox' checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
      </Field>
      <button className='danger'>Delete account</button>
    </form>
  );
}

export default function Profile() {
  return (
    <>
      <h1>Profile</h1>
      <ProfileForm />
      <PasswordForm />
      <EmailForm />
      <DeleteForm />
    </>
  );
}