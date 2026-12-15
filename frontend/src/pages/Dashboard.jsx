import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Field from '../components/Field.jsx';
import ProgressBar from '../components/ProgressBar.jsx';
import { money } from '../lib.js';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [summary, setSummary] = useState(null);
  const [period, setPeriod] = useState({ from: '', to: '' });
  const [error, setError] = useState('');

  async function load(range) {
    setError('');
    try {
      const [dash, sum] = await Promise.all([
        api('/dashboard'),
        api('/reports/summary', { query: range }),
      ]);
      setData(dash);
      setSummary(sum);
    } catch (err) {
      setError(err.fields ? Object.values(err.fields).join(' ') : err.message);
    }
  }

  useEffect(() => { load({}); }, []);

  if (!data || !summary) {
    return error ? <p className='error' role='alert'>{error}</p> : <p>Loading...</p>;
  }
  const c = user.currency;

  return (
    <>
      <h1>Dashboard</h1>
      {error && <p className='error' role='alert'>{error}</p>}

      <div className='grid'>
        <div className='card'><div className='muted'>Income</div><div className='stat'>{money(data.balance.income, c)}</div></div>
        <div className='card'><div className='muted'>Expenses</div><div className='stat'>{money(data.balance.expense, c)}</div></div>
        <div className='card'><div className='muted'>Balance</div><div className='stat'>{money(data.balance.net, c)}</div></div>
      </div>

      <div className='card'>
        <h2>Budget for {data.month}</h2>
        {data.budget ? (
          <>
            <ProgressBar title='Total budget' status={data.budget.overall} currency={c} />
            {data.budget.categories.map((cat) => (
              <ProgressBar key={cat.categoryId} title={cat.name} status={cat} currency={c} />
            ))}
          </>
        ) : (
          <p>No budget for this month yet. <Link to='/budget'>Set a budget</Link></p>
        )}
      </div>

      <div className='card'>
        <h2>Recent transactions</h2>
        {data.recentTransactions.length === 0 && <p>No transactions yet. <Link to='/transactions'>Add one</Link></p>}
        {data.recentTransactions.map((t) => (
          <div className='tx-row' key={t.id}>
            <span>{t.date} - {t.categoryName}</span>
            <span>{t.type === 'expense' ? '-' : '+'}{money(t.amount, c)}</span>
          </div>
        ))}
      </div>

      <div className='card'>
        <h2>Expenses by category</h2>
        <p className='muted'>{summary.from} to {summary.to}</p>
        <form className='row' onSubmit={(e) => { e.preventDefault(); load(period); }}>
          <Field label='Summary from'>
            <input type='date' value={period.from} onChange={(e) => setPeriod({ ...period, from: e.target.value })} />
          </Field>
          <Field label='Summary to'>
            <input type='date' value={period.to} onChange={(e) => setPeriod({ ...period, to: e.target.value })} />
          </Field>
          <Field label='&nbsp;'>
            <button>Apply</button>
          </Field>
        </form>
        {summary.byCategory.length === 0 ? (
          <p>No expenses in this period.</p>
        ) : (
          <div className='table-wrap'>
            <table>
              <thead><tr><th>Category</th><th>Total</th><th>Share</th></tr></thead>
              <tbody>
                {summary.byCategory.map((r) => (
                  <tr key={r.categoryId}><td>{r.name}</td><td>{money(r.total, c)}</td><td>{r.percent}%</td></tr>
                ))}
              </tbody>
              <tfoot><tr><th>Total</th><th>{money(summary.totalExpense, c)}</th><th /></tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}