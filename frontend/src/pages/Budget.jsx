import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Field from '../components/Field.jsx';
import ProgressBar from '../components/ProgressBar.jsx';
import { asList, currentMonth, normalizeCategory } from '../lib.js';

export default function Budget() {
  const { user } = useAuth();
  const thisMonth = currentMonth(user?.timeZone || 'UTC');
  const [month, setMonth] = useState(thisMonth);
  const [expenseCats, setExpenseCats] = useState([]);
  const [budget, setBudget] = useState(null);     // the status object from the API, or null
  const [total, setTotal] = useState('');
  const [limits, setLimits] = useState({});         // categoryId -> amount
  const [warnings, setWarnings] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const readOnly = month < thisMonth;               // past months cannot be changed (REQ-BUD-03)

  function apply(b) {
    setBudget(b);
    setTotal(b ? b.overall.limit : '');
    setLimits(Object.fromEntries((b?.categories ?? []).map((c) => [c.categoryId, c.limit])));
  }

  useEffect(() => {
    api('/categories').then((d) =>
      setExpenseCats(asList(d, 'categories').map(normalizeCategory).filter((c) => c.type === 'expense')));
  }, []);

  const load = useCallback(async () => {
    setErrors({});
    setWarnings([]);
    setMessage('');
    try {
      const { budget: b } = await api(`/budgets/${month}`);
      apply(b);
    } catch (err) {
      if (err.status === 404) apply(null);   // no budget for this month yet
      else setMessage(err.message);
    }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage('');
    const categoryLimits = Object.entries(limits)
      .filter(([, v]) => v !== '')
      .map(([categoryId, limitAmount]) => ({ categoryId, limitAmount }));
    try {
      const res = await api(`/budgets/${month}`, { method: 'PUT', body: { totalAmount: total, categoryLimits } });
      apply(res.budget);
      setWarnings(res.warnings);
      setMessage('Budget saved.');
    } catch (err) {
      setErrors(err.fields ?? {});
      setMessage(err.fields ? '' : err.message);
    }
  }

  async function copyPrevious() {
    if (budget && !window.confirm('This replaces the budget of this month. Continue?')) return;
    try {
      const res = await api(`/budgets/${month}/copy-previous`, { method: 'POST' });
      apply(res.budget);
      setWarnings(res.warnings);
      setMessage('Copied from the previous month.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function remove() {
    if (!window.confirm('Delete the budget of this month?')) return;
    try {
      await api(`/budgets/${month}`, { method: 'DELETE' });
      apply(null);
      setMessage('Budget deleted.');
    } catch (err) {
      setMessage(err.message);
    }
  }

  return (
    <>
      <h1>Budget</h1>

      <div className='card'>
        <Field label='Month'>
          <input type='month' value={month} onChange={(e) => setMonth(e.target.value)} />
        </Field>
        {readOnly && <p className='warning'>This month is in the past, so the budget is read-only.</p>}
        {message && <p role='status'>{message}</p>}
        {warnings.map((w) => <p key={w.code} className='warning' role='alert'>{w.message}</p>)}
        {budget ? (
          <>
            <ProgressBar title='Total budget' status={budget.overall} currency={user.currency} />
            {budget.categories.map((c) => (
              <ProgressBar key={c.categoryId} title={c.name} status={c} currency={user.currency} />
            ))}
          </>
        ) : (
          <p>No budget for {month} yet.</p>
        )}
      </div>

      <form className='card' onSubmit={save}>
        <h2>{budget ? 'Edit budget' : 'Set a budget'}</h2>
        <Field label='Total budget' error={errors.totalAmount}>
          <input inputMode='decimal' value={total} disabled={readOnly} onChange={(e) => setTotal(e.target.value)} />
        </Field>
        <p className='muted'>Optional limits per expense category</p>
        {errors.categoryLimits && <p className='error' role='alert'>{errors.categoryLimits}</p>}
        {expenseCats.map((c) => (
          <Field key={c.id} label={`Limit for ${c.name}`}>
            <input inputMode='decimal' value={limits[c.id] ?? ''} disabled={readOnly}
                   onChange={(e) => setLimits({ ...limits, [c.id]: e.target.value })} />
          </Field>
        ))}
        <div className='row'>
          <button className='primary' disabled={readOnly}>Save budget</button>
          <button type='button' disabled={readOnly} onClick={copyPrevious}>Copy from previous month</button>
          {budget && <button type='button' className='danger' disabled={readOnly} onClick={remove}>Delete budget</button>}
        </div>
      </form>
    </>
  );
}