import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Field from '../components/Field.jsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  async function submit(e) {
    e.preventDefault();
    const res = await api('/auth/password/forgot', { method: 'POST', body: { email } });
    setMessage(res.message);  
  }

  return (
    <form className='narrow card' onSubmit={submit}>
      <h1>Reset your password</h1>
      <Field label='Email'>
        <input type='email' value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <button className='primary'>Send reset link</button>
      {message && <p className='success'>{message}</p>}
      <p><Link to='/login'>Back to log in</Link></p>
    </form>
  );
}