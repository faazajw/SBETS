import { useState } from 'react';
import { money } from '../lib.js';

export default function TransactionRow({ tx, currency = 'IDR', onEdit, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const sign = tx.type === 'expense' ? '-' : '+';
  const detail = [tx.source, tx.notes].filter(Boolean).join(' - ');

  return (
    <div className='tx-row'>
      <div>
        <strong>{tx.categoryName ?? 'Category'}</strong> <span className='muted'>{tx.date}</span>
        {detail && <div className='muted'>{detail}</div>}
      </div>
      <div className='row'>
        <span>{sign}{money(tx.amount, currency)}</span>
        {confirming ? (
          <>
            <span>Delete this transaction?</span>
            <button type='button' onClick={() => { setConfirming(false); onDelete(tx.id); }}>Yes</button>
            <button type='button' onClick={() => setConfirming(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button type='button' onClick={() => onEdit?.(tx)}>Edit</button>
            <button type='button' className='danger' onClick={() => setConfirming(true)}>Delete</button>
          </>
        )}
      </div>
    </div>
  );
}