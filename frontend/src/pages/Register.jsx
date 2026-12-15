import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Field from '../components/Field.jsx';
import { CURRENCIES } from '../lib.js';

const ZONES = Intl.supportedValuesOf('timeZone');
const guess = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function Register() {
  const [form, setForm] = useState({
    name: '', email: '', password: '', currency: 'IDR',
    timeZone: ZONES.includes(guess) ? guess : 'UTC', acceptTerms: false,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) =>
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const res = await api('/auth/register', { method: 'POST', body: form });
      setMessage(res.message);
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (message) {
    return (
      <div className='narrow card'>
        <h1>Check your email</h1>
        <p className='success'>{message}</p>
        <Link to='/login'>Go to log in</Link>
      </div>
    );
  }

  return (
    <form className='narrow card' onSubmit={submit}>
      <h1>Create your account</h1>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      <Field label='Name' error={errors.name}>
        <input value={form.name} onChange={set('name')} />
      </Field>
      <Field label='Email' error={errors.email}>
        <input type='email' value={form.email} onChange={set('email')} />
      </Field>
      <Field label='Password' error={errors.password}>
        <input type='password' value={form.password} onChange={set('password')} />
      </Field>
      <Field label='Currency' error={errors.currency}>
        <select value={form.currency} onChange={set('currency')}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <Field label='Time zone' error={errors.timeZone}>
        <select value={form.timeZone} onChange={set('timeZone')}>
          {ZONES.map((z) => <option key={z}>{z}</option>)}
        </select>
      </Field>
      <Field label='I accept the terms' inline error={errors.acceptTerms}>
        <input type='checkbox' checked={form.acceptTerms} onChange={set('acceptTerms')} />
      </Field>
      <button className='primary' disabled={busy}>Register</button>
      <p>Already have an account? <Link to='/login'>Log in</Link></p>
    </form>
  );
}