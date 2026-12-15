import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Field from '../components/Field.jsx';
import { asList, normalizeCategory } from '../lib.js';

export default function Categories() {
  const [cats, setCats] = useState([]);
  const [form, setForm] = useState({ name: '', type: 'expense' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(null);     // { id, name }
  const [removing, setRemoving] = useState(null);   // { cat, replacementId }

  async function load() {
    const data = await api('/categories');
    setCats(asList(data, 'categories').map(normalizeCategory));
  }
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault();
    setErrors({});
    setMessage('');
    try {
      await api('/categories', { method: 'POST', body: form });
      setForm({ ...form, name: '' });
      await load();
    } catch (err) {
      setErrors(err.fields ?? { name: err.message });   // for example CATEGORY_NAME_TAKEN
    }
  }

  async function rename(e) {
    e.preventDefault();
    try {
      await api(`/categories/${editing.id}`, { method: 'PATCH', body: { name: editing.name } });
      setEditing(null);
      await load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function remove(cat, replacementId) {
    setMessage('');
    try {
      await api(`/categories/${cat.id}`, { method: 'DELETE', query: { replacementId } });
      setRemoving(null);
      await load();
    } catch (err) {
      if (err.code === 'CATEGORY_REPLACEMENT_REQUIRED') {
        setRemoving({ cat, replacementId: '' });   // the category is used: ask for a replacement (REQ-CAT-04)
      } else {
        setRemoving(null);
        setMessage(err.message);
      }
    }
  }

  function section(type, title) {
    const list = cats.filter((c) => c.type === type);
    return (
      <div className='card'>
        <h2>{title}</h2>
        {list.map((c) => (
          <div className='tx-row' key={c.id}>
            {editing?.id === c.id ? (
              <form className='row' onSubmit={rename}>
                <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                <button className='primary'>Save name</button>
                <button type='button' onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <span>{c.name} {c.isDefault && <span className='muted'>(default)</span>}</span>
                {!c.isDefault && (
                  <span className='row'>
                    <button onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</button>
                    <button className='danger' onClick={() => {
                      if (window.confirm(`Delete the category ${c.name}?`)) remove(c);
                    }}>Delete</button>
                  </span>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    );
  }

  const replacements = removing ? cats.filter((c) => c.type === removing.cat.type && c.id !== removing.cat.id) : [];

  return (
    <>
      <h1>Categories</h1>
      {message && <p className='error' role='alert'>{message}</p>}

      <form className='card' onSubmit={add}>
        <h2>Add a category</h2>
        <Field label='Category name' error={errors.name}>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label='Category type' error={errors.type}>
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value='expense'>Expense</option>
            <option value='income'>Income</option>
          </select>
        </Field>
        <button className='primary'>Add category</button>
      </form>

      {removing && (
        <div className='card'>
          <p>{removing.cat.name} is used by transactions. Choose a category to move them to.</p>
          <Field label='Replacement category'>
            <select value={removing.replacementId} onChange={(e) => setRemoving({ ...removing, replacementId: e.target.value })}>
              <option value=''>Choose...</option>
              {replacements.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className='row'>
            <button className='danger' disabled={!removing.replacementId}
                    onClick={() => remove(removing.cat, removing.replacementId)}>Move transactions and delete</button>
            <button onClick={() => setRemoving(null)}>Cancel</button>
          </div>
        </div>
      )}

      {section('expense', 'Expense categories')}
      {section('income', 'Income categories')}
    </>
  );
}