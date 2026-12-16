import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Field from '../components/Field.jsx';
import ProgressBar from '../components/ProgressBar.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import TransactionRow from '../components/TransactionRow.jsx';
import { asList, money, normalizeCategory } from '../lib.js';

const EMPTY = { q: '', type: '', categoryId: '', from: '', to: '', minAmount: '', maxAmount: '' };

export default function Transactions() {
  const { user } = useAuth();
  const [cats, setCats] = useState([]);
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [budget, setBudget] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);   // bump to reload the list

  useEffect(() => {
    api('/categories').then((d) => setCats(asList(d, 'categories').map(normalizeCategory)));
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      setResult(await api('/transactions', { query: { ...filters, page } }));
    } catch (err) {
      setError(err.fields ? Object.values(err.fields).join(' ') : err.message);
    }
  }, [filters, page, tick]);
  useEffect(() => { load(); }, [load]);

  async function create(body) {
    const res = await api('/transactions', { method: 'POST', body });
    setBudget(res.budget?.overall ?? null);   // REQ-TRX-05: the budget status updates right away
    setPage(1);
    setTick((t) => t + 1);
  }

  async function update(body) {
    const res = await api(`/transactions/${editing.id}`, { method: 'PATCH', body });
    setBudget(res.budget?.overall ?? null);
    setEditing(null);
    setTick((t) => t + 1);
  }

  async function remove(id) {
    try {
      const res = await api(`/transactions/${id}`, { method: 'DELETE' });
      setBudget(res.budget?.overall ?? null);
      setTick((t) => t + 1);
    } catch (err) {
      setError(err.message);
    }
  }

  const pages = result ? Math.max(1, Math.ceil(result.totalCount / result.pageSize)) : 1;
  const field = (key) => (e) => setDraft({ ...draft, [key]: e.target.value });

  return (
    <>
      <h1>Transactions</h1>

      <div className='card'>
        {editing ? (
          <>
            <h2>Edit transaction</h2>
            <TransactionForm key={editing.id} categories={cats} timeZone={user.timeZone} submitLabel='Update'
              initial={{
                type: editing.type, categoryId: editing.categoryId, amount: editing.amount, date: editing.date,
                paymentMethod: editing.paymentMethod ?? '', source: editing.source ?? '', notes: editing.notes ?? '',
              }}
              onSubmit={update} onCancel={() => setEditing(null)} />
          </>
        ) : (
          <>
            <h2>Add a transaction</h2>
            <TransactionForm categories={cats} timeZone={user.timeZone} onSubmit={create} />
          </>
        )}
      </div>

      {budget && (
        <div className='card'>
          <ProgressBar title='Budget this month' status={budget} currency={user.currency} />
        </div>
      )}

      <form className='card' onSubmit={(e) => { e.preventDefault(); setPage(1); setFilters(draft); }}>
        <h2>Search and filter</h2>
        <div className='grid'>
          <Field label='Search text'><input value={draft.q} onChange={field('q')} /></Field>
          <Field label='Filter by type'>
            <select value={draft.type} onChange={field('type')}>
              <option value=''>All</option>
              <option value='income'>Income</option>
              <option value='expense'>Expense</option>
            </select>
          </Field>
          <Field label='Filter by category'>
            <select value={draft.categoryId} onChange={field('categoryId')}>
              <option value=''>All</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label='From date'><input type='date' value={draft.from} onChange={field('from')} /></Field>
          <Field label='To date'><input type='date' value={draft.to} onChange={field('to')} /></Field>
          <Field label='Minimum amount'><input inputMode='decimal' value={draft.minAmount} onChange={field('minAmount')} /></Field>
          <Field label='Maximum amount'><input inputMode='decimal' value={draft.maxAmount} onChange={field('maxAmount')} /></Field>
        </div>
        <div className='row'>
          <button className='primary'>Apply filters</button>
          <button type='button' onClick={() => { setDraft(EMPTY); setFilters(EMPTY); setPage(1); }}>Reset</button>
        </div>
      </form>

      <div className='card'>
        {error && <p className='error' role='alert'>{error}</p>}
        {result && (
          <>
            <p className='muted'>
              {result.totalCount} results - Income {money(result.totals.income, user.currency)} - Expenses {money(result.totals.expense, user.currency)}
            </p>
            {result.items.length === 0 && <p>No transactions found.</p>}
            {result.items.map((t) => (
              <TransactionRow key={t.id} tx={t} currency={user.currency}
                onEdit={(tx) => { setEditing(tx); window.scrollTo(0, 0); }} onDelete={remove} />
            ))}
            <div className='row between' style={{ marginTop: 12 }}>
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}