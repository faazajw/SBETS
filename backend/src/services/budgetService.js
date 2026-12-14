import Decimal from 'decimal.js';
import { withTransaction } from '../db/unitOfWork.js';
import { AppError, validation } from '../errors.js';
import { isMonth, isUuid, isPositiveAmount, currentMonthIn, previousMonth } from '../validation.js';
import { budgetStatus } from '../domain/budgetStatus.js';

const readOnly = () => new AppError(422, 'BUDGET_MONTH_READ_ONLY', 'Budgets for past months cannot be changed.');
const notFound = (message = 'Budget not found.') => new AppError(404, 'NOT_FOUND', message);

function checkMonth(month) {
  if (!isMonth(month)) throw validation({ month: 'Use the format YYYY-MM.' });
}

function checkEditable(month, user) {
  checkMonth(month);
  if (month < currentMonthIn(user.timeZone)) throw readOnly();   
}

export async function getBudgetStatus(db, userId, month) {
  const first = `${month}-01`;
  const b = await db.query(
    `SELECT id, total_amount FROM budgets WHERE user_id = $1 AND budget_month = $2`, [userId, first]);
  if (!b.rows[0]) return null;   

  const spent = await db.query(
    `SELECT category_id, sum(amount) AS spent
       FROM transactions
      WHERE user_id = $1 AND type = 'expense'
        AND transaction_date >= $2::date AND transaction_date < ($2::date + interval '1 month')
      GROUP BY category_id`, [userId, first]);
  const spentBy = new Map(spent.rows.map((r) => [r.category_id, r.spent]));
  const total = spent.rows.reduce((acc, r) => acc.plus(r.spent), new Decimal(0));

  const limits = await db.query(
    `SELECT l.category_id, l.limit_amount, c.name
       FROM budget_category_limits l JOIN categories c ON c.id = l.category_id
      WHERE l.budget_id = $1 ORDER BY c.name`, [b.rows[0].id]);

  return {
    month,
    overall: budgetStatus(total.toFixed(2), b.rows[0].total_amount),   
    categories: limits.rows.map((l) => ({
      categoryId: l.category_id,
      name: l.name,
      ...budgetStatus(spentBy.get(l.category_id) ?? '0', l.limit_amount),
    })),
  };
}

export async function getBudget({ pool }, user, month) {
  checkMonth(month);
  const budget = await getBudgetStatus(pool, user.id, month);
  if (!budget) throw notFound();
  return { budget };
}

async function saveBudget(db, userId, month, totalAmount, limits) {
  const ids = limits.map((l) => l.categoryId);
  if (ids.length > 0) {
    const ok = await db.query(
      `SELECT id FROM categories
        WHERE id = ANY($1::uuid[]) AND type = 'expense' AND (user_id IS NULL OR user_id = $2)`,
      [ids, userId]);
    if (ok.rowCount !== ids.length) {
      throw validation({ categoryLimits: 'Use your own or default expense categories.' });
    }
  }

  const { rows } = await db.query(
    `INSERT INTO budgets (user_id, budget_month, total_amount) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, budget_month)
     DO UPDATE SET total_amount = EXCLUDED.total_amount, updated_at = now()
     RETURNING id`, [userId, `${month}-01`, totalAmount]);
  await db.query(`DELETE FROM budget_category_limits WHERE budget_id = $1`, [rows[0].id]);
  for (const l of limits) {
    await db.query(
      `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount) VALUES ($1, $2, $3)`,
      [rows[0].id, l.categoryId, l.limitAmount]);
  }

  const sum = limits.reduce((acc, l) => acc.plus(l.limitAmount), new Decimal(0));
  const warnings = sum.gt(totalAmount)
    ? [{ code: 'CATEGORY_LIMITS_EXCEED_TOTAL', message: 'Category limits add up to more than the overall budget.' }]
    : [];
  return { budget: await getBudgetStatus(db, userId, month), warnings };
}

export async function putBudget({ pool }, user, month, input = {}) {
  checkEditable(month, user);

  const fields = {};
  if (!isPositiveAmount(input.totalAmount)) fields.totalAmount = 'Enter an amount greater than zero.';
  const limits = input.categoryLimits ?? [];
  if (!Array.isArray(limits)) {
    fields.categoryLimits = 'Send a list of category limits.';
  } else {
    const seen = new Set();
    for (const l of limits) {
      if (!l || !isUuid(l.categoryId) || !isPositiveAmount(l.limitAmount)) {
        fields.categoryLimits = 'Each limit needs a category id and an amount greater than zero.';
        break;
      }
      if (seen.has(l.categoryId)) {
        fields.categoryLimits = 'Each category can only appear once.';
        break;
      }
      seen.add(l.categoryId);
    }
  }
  if (Object.keys(fields).length) throw validation(fields);

  return withTransaction(pool, (db) => saveBudget(db, user.id, month, input.totalAmount, limits));
}

export async function deleteBudget({ pool }, user, month) {
  checkEditable(month, user);
  const r = await pool.query(
    `DELETE FROM budgets WHERE user_id = $1 AND budget_month = $2`, [user.id, `${month}-01`]);
  if (r.rowCount === 0) throw notFound();   
}

export async function copyPrevious({ pool }, user, month) {
  checkEditable(month, user);
  return withTransaction(pool, async (db) => {
    const src = await db.query(
      `SELECT id, total_amount FROM budgets WHERE user_id = $1 AND budget_month = $2`,
      [user.id, `${previousMonth(month)}-01`]);
    if (!src.rows[0]) throw notFound('There is no budget in the previous month.');
    const lim = await db.query(
      `SELECT category_id, limit_amount FROM budget_category_limits WHERE budget_id = $1`, [src.rows[0].id]);
    const limits = lim.rows.map((r) => ({ categoryId: r.category_id, limitAmount: r.limit_amount }));
    return saveBudget(db, user.id, month, src.rows[0].total_amount, limits);   
  });
}