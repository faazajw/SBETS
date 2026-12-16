import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, it, expect } from 'vitest';
import TransactionRow from './TransactionRow.jsx';

it('T-23 asks for confirmation before deleting', async () => {
  const onDelete = vi.fn();
  const tx = { id: 't1', type: 'expense', amount: '10000.00', date: '2026-12-01' };
  render(<TransactionRow tx={tx} onDelete={onDelete} />);

  await userEvent.click(screen.getByRole('button', { name: /delete/i }));
  expect(onDelete).not.toHaveBeenCalled();            // the dialog is open, nothing deleted yet
  await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
  expect(onDelete).not.toHaveBeenCalled();            // cancelled

  await userEvent.click(screen.getByRole('button', { name: /delete/i }));
  await userEvent.click(screen.getByRole('button', { name: /yes/i }));
  expect(onDelete).toHaveBeenCalledWith('t1');
});