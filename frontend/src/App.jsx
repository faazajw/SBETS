import { useEffect, useState } from 'react';
import Categories from './pages/Categories.jsx';

export default function App() {
  const [status, setStatus] = useState('checking...');
  useEffect(() => {
    fetch('/api/v1/health')
      .then((r) => r.json())
      .then((d) => setStatus(d.status))
      .catch(() => setStatus('failed'));
  }, []);
  return <h1>SBETS: API {status}</h1>;
}