import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';

export default function ConfirmEmailChange() {
  const [params] = useSearchParams();
  const [result, setResult] = useState({ status: 'working', message: '' });
  const called = useRef(false);

  useEffect(() => {
    if (called.current) return;
    called.current = true;
    api('/me/email/confirm', { method: 'POST', body: { token: params.get('token') } })
      .then((res) => setResult({ status: 'ok', message: res.message }))
      .catch((err) => setResult({ status: 'error', message: err.fields?.token ?? err.message }));
  }, [params]);

  return (
    <div className='narrow card'>
      <h1>Confirm email change</h1>
      {result.status === 'working' && <p>Confirming...</p>}
      {result.status === 'ok' && <p className='success'>{result.message}</p>}
      {result.status === 'error' && <p className='error' role='alert'>{result.message}</p>}
      <Link to='/login'>Go to log in</Link>
    </div>
  );
}