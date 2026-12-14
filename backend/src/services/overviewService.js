import Decimal from 'decimal.js';
import { validation } from '../errors.js';
import { isMonth, isRealDate, currentMonthIn } from '../validation.js';
import * as transactions from '../repositories/transactions.js';
import { getBudgetStatus } from './budgetService.js';

export async function dashboard({ pool }, user, query = {}) {
  const month = query.month ?? currentMonthIn(user.timeZone);
  if (!isMonth(month)) throw validation({ month: 'Use the format YYYY-MM.' });

  const recent = await pool.query(
    `SELECT t.*, c.name AS category_name
       FROM transactions t JOIN categories c ON c.id = t.category_id
      WHERE t.user_id = $1
      ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC LIMIT 5`, [user.id]);

  return {
    month,
    balance: await transactions.balance(pool, user.id),
    budget: await getBudgetStatus(pool, user.id, month),
    recentTransactions: recent.rows.map((r) => ({ ...transactions.toApi(r), categoryName: r.category_name })),
  };
}

function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();   
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

// REQ-CAT-05: total and proportion of expenses per category. Part 2 extends this report.
export async function expenseSummary({ pool }, user, query = {}) {
  const range = monthRange(currentMonthIn(user.timeZone));
  const from = query.from ?? range.from;
  const to = query.to ?? range.to;

  const fields = {};
  if (!isRealDate(from)) fields.from = 'Use the format YYYY-MM-DD.';
  if (!isRealDate(to)) fields.to = 'Use the format YYYY-MM-DD.';
  if (Object.keys(fields).length) throw validation(fields);
  if (from > to) throw validation({ from: 'The start date cannot be after the end date.' });

  const { rows } = await pool.query(
    `SELECT c.id AS category_id, c.name, sum(t.amount) AS total
       FROM transactions t JOIN categories c ON c.id = t.category_id
      WHERE t.user_id = $1 AND t.type = 'expense' AND t.transaction_date BETWEEN $2 AND $3
      GROUP BY c.id, c.name
      ORDER BY total DESC, c.name`, [user.id, from, to]);

  const totalExpense = rows.reduce((acc, r) => acc.plus(r.total), new Decimal(0));
  return {
    from,
    to,
    totalExpense: totalExpense.toFixed(2),
    byCategory: rows.map((r) => ({   // when rows is empty there is no division by zero
      categoryId: r.category_id,
      name: r.name,
      total: new Decimal(r.total).toFixed(2),
      percent: new Decimal(r.total).times(100).div(totalExpense).toFixed(1),
    })),
  };
}