import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Field from '../components/Field.jsx';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState({ status: 'working', message: '' });
  const [email, setEmail] = useState('');
  const [info, setInfo] = useState('');
  const called = useRef(false);

  useEffect(() => {
    if (called.current) return;
    called.current = true;
    api('/auth/verify-email', { method: 'POST', body: { token: params.get('token') } })
      .then(() => setState({ status: 'ok', message: 'Email verified successfully. You can now log in.' }))
      .catch((err) => setState({ status: 'error', message: err.fields?.token ?? err.message }));
  }, [params]);

  async function resend(e) {
    e.preventDefault();
    const res = await api('/auth/resend-verification', { method: 'POST', body: { email } });
    setInfo(res.message);
  }

  return (
    <div className='narrow card'>
      <h1>Email verification</h1>
      {state.status === 'working' && <p>Verifying...</p>}
      {state.status === 'ok' && (
        <>
          <p className='success'>{state.message}</p>
          <Link to='/login'>Go to log in</Link>
        </>
      )}
      {state.status === 'error' && (
        <>
          <p className='error' role='alert'>{state.message}</p>
          <form onSubmit={resend}>
            <Field label='Email'>
              <input type='email' value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <button>Resend verification email</button>
          </form>
          {info && <p className='success'>{info}</p>}
        </>
      )}
    </div>
  );
}