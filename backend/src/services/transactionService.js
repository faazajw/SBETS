import { withTransaction } from '../db/unitOfWork.js';
import { AppError, validation } from '../errors.js';
import { isUuid, isPositiveAmount, isAmountString, isRealDate, todayIn } from '../validation.js';
import * as transactions from '../repositories/transactions.js';
import { budgetForMonth } from './budgetHook.js';

export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'debit_card', 'credit_card', 'e_wallet', 'other'];
const notFound = () => new AppError(404, 'NOT_FOUND', 'Transaction not found.');

export function validateTransaction(input = {}, user) {
  const f = {};
  if (!['income', 'expense'].includes(input.type)) f.type = 'Choose income or expense.';
  if (!isUuid(input.categoryId)) f.categoryId = 'Choose a category.';
  if (!isPositiveAmount(input.amount)) f.amount = 'Enter an amount greater than zero (maximum 2 decimals).';
  const today = todayIn(user.timeZone);
  const date = input.date ?? today;
  if (!isRealDate(date)) f.date = 'Enter a valid date (YYYY-MM-DD).';
  else if (date > today) f.date = 'The date cannot be in the future.';   // date strings can be compared directly
  if (input.paymentMethod != null && !PAYMENT_METHODS.includes(input.paymentMethod)) {
    f.paymentMethod = 'Choose a valid payment method.';
  }
  if (input.source != null && String(input.source).length > 100) f.source = 'Source can be at most 100 characters.';
  if (input.notes != null && String(input.notes).length > 500) f.notes = 'Notes can be at most 500 characters.';
  if (Object.keys(f).length) throw validation(f);
  return {
    type: input.type, categoryId: input.categoryId, amount: input.amount, date,
    paymentMethod: input.paymentMethod ?? null, source: input.source ?? null, notes: input.notes ?? null,
  };
}

async function checkCategory(db, userId, t) {
  const { rows } = await db.query(
    `SELECT id, type FROM categories WHERE id = $1 AND (user_id IS NULL OR user_id = $2)`,
    [t.categoryId, userId]);
  if (!rows[0]) throw validation({ categoryId: 'Choose an existing category.' });
  if (rows[0].type !== t.type) {
    throw validation({ categoryId: 'Category type does not match the transaction type.' });
  }
}

function parseListQuery(q) {
  const f = {};
  const filters = {};
  for (const key of ['from', 'to']) {
    if (q[key] === undefined) continue;
    if (isRealDate(q[key])) filters[key] = q[key];
    else f[key] = 'Use the format YYYY-MM-DD.';
  }
  if (q.type !== undefined) {
    if (['income', 'expense'].includes(q.type)) filters.type = q.type;
    else f.type = 'Use income or expense.';
  }
  if (q.categoryId !== undefined) {
    if (isUuid(q.categoryId)) filters.categoryId = q.categoryId;
    else f.categoryId = 'Use a valid category id.';
  }
  if (q.paymentMethod !== undefined) {
    if (PAYMENT_METHODS.includes(q.paymentMethod)) filters.paymentMethod = q.paymentMethod;
    else f.paymentMethod = 'Use a valid payment method.';
  }
  for (const key of ['minAmount', 'maxAmount']) {
    if (q[key] === undefined) continue;
    if (isAmountString(q[key])) filters[key] = q[key];
    else f[key] = 'Enter a valid amount.';
  }
  if (q.q !== undefined) {
    const text = String(q.q).trim();
    if (text.length > 100) f.q = 'Search text is too long.';
    else if (text) filters.q = text;
  }
  let page = 1;
  if (q.page !== undefined) {
    if (/^[1-9]\d{0,5}$/.test(String(q.page))) page = Number(q.page);
    else f.page = 'Use a page number of 1 or more.';
  }
  if (Object.keys(f).length) throw validation(f);
  return { filters, page };
}

async function result(db, userId, transaction) {
  return {
    transaction,
    balance: await transactions.balance(db, userId),
    budget: await budgetForMonth(db, userId, transaction.date.slice(0, 7)),
  };
}

export async function createTransaction({ pool }, user, input) {
  const clean = validateTransaction(input, user);
  return withTransaction(pool, async (db) => {
    await checkCategory(db, user.id, clean);
    const transaction = await transactions.insert(db, user.id, clean);
    // Part 2: updateMonthlySummary(...) and evaluateAlerts(...).
    return result(db, user.id, transaction);
  });
}

export async function listTransactions({ pool }, user, query = {}) {
  const { filters, page } = parseListQuery(query);
  return transactions.list(pool, user.id, filters, page);
}

export async function getTransaction({ pool }, user, id) {
  if (!isUuid(id)) throw notFound();
  const transaction = await transactions.findById(pool, user.id, id);
  if (!transaction) throw notFound();
  return { transaction };
}

export async function updateTransaction({ pool }, user, id, input = {}) {
  if (!isUuid(id)) throw notFound();
  return withTransaction(pool, async (db) => {
    const old = await transactions.findById(db, user.id, id);
    if (!old) throw notFound();
    const merged = {
      type: input.type ?? old.type,
      categoryId: input.categoryId ?? old.categoryId,
      amount: input.amount ?? old.amount,
      date: input.date ?? old.date,
      paymentMethod: input.paymentMethod !== undefined ? input.paymentMethod : old.paymentMethod,
      source: input.source !== undefined ? input.source : old.source,
      notes: input.notes !== undefined ? input.notes : old.notes,
    };
    const clean = validateTransaction(merged, user);
    await checkCategory(db, user.id, clean);
    const transaction = await transactions.update(db, user.id, id, clean);
    return result(db, user.id, transaction);
  });
}

export async function deleteTransaction({ pool }, user, id) {
  if (!isUuid(id)) throw notFound();
  return withTransaction(pool, async (db) => {
    const old = await transactions.findById(db, user.id, id);
    if (!old) throw notFound();
    await transactions.remove(db, user.id, id);
    return {
      balance: await transactions.balance(db, user.id),
      budget: await budgetForMonth(db, user.id, old.date.slice(0, 7)),
    };
  });
}