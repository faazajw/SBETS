import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Field from '../components/Field.jsx';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const [newPassword, setNewPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    try {
      const res = await api('/auth/password/reset', {
        method: 'POST', body: { token: params.get('token'), newPassword },
      });
      setMessage(res.message);
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    }
  }

  if (message) {
    return (
      <div className='narrow card'>
        <p className='success'>{message}</p>
        <Link to='/login'>Go to log in</Link>
      </div>
    );
  }

  return (
    <form className='narrow card' onSubmit={submit}>
      <h1>Choose a new password</h1>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      {errors.token && <p className='error' role='alert'>{errors.token}</p>}
      <Field label='New password' error={errors.newPassword}>
        <input type='password' value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
      </Field>
      <button className='primary'>Change password</button>
    </form>
  );
}