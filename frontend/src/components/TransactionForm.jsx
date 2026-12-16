import { useState } from 'react';
import Field from './Field.jsx';
import { PAYMENT_METHODS, todayIn } from '../lib.js';

export default function TransactionForm({ categories, timeZone, initial, submitLabel = 'Save', onSubmit, onCancel }) {
  const [form, setForm] = useState(initial ?? {
    type: 'expense', categoryId: '', amount: '', date: todayIn(timeZone),
    paymentMethod: '', source: '', notes: '',
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const options = categories.filter((c) => c.type === form.type);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const body = {
      ...form,
      paymentMethod: form.paymentMethod || null,
      source: form.source || null,
      notes: form.notes || null,
    };
    try {
      await onSubmit(body);
      if (!initial) setForm({ ...form, amount: '', source: '', notes: '' });
    } catch (err) {
      setErrors(err.fields ?? { form: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {errors.form && <p className='error' role='alert'>{errors.form}</p>}
      <div className='row' style={{ marginBottom: 12 }}>
        <label><input type='radio' name='type' value='expense' checked={form.type === 'expense'}
          onChange={() => setForm({ ...form, type: 'expense', categoryId: '' })} /> Expense</label>
        <label><input type='radio' name='type' value='income' checked={form.type === 'income'}
          onChange={() => setForm({ ...form, type: 'income', categoryId: '' })} /> Income</label>
      </div>
      <Field label='Category' error={errors.categoryId}>
        <select value={form.categoryId} onChange={set('categoryId')}>
          <option value=''>Choose...</option>
          {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label='Amount' error={errors.amount}>
        <input inputMode='decimal' placeholder='45000.50' value={form.amount} onChange={set('amount')} />
      </Field>
      <Field label='Date' error={errors.date}>
        <input type='date' max={todayIn(timeZone)} value={form.date} onChange={set('date')} />
      </Field>
      <Field label='Payment method' error={errors.paymentMethod}>
        <select value={form.paymentMethod ?? ''} onChange={set('paymentMethod')}>
          <option value=''>Not specified</option>
          {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      <Field label='Source' error={errors.source}>
        <input value={form.source ?? ''} onChange={set('source')} />
      </Field>
      <Field label='Notes' error={errors.notes}>
        <input value={form.notes ?? ''} onChange={set('notes')} />
      </Field>
      <div className='row'>
        <button className='primary' disabled={busy}>{submitLabel}</button>
        {onCancel && <button type='button' onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}