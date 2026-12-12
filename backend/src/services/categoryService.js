import { withTransaction } from '../db/unitOfWork.js';
import { AppError, validation } from '../errors.js';
import { isUuid } from '../validation.js';
import * as categories from '../repositories/categories.js';

const TYPES = ['income', 'expense'];

const toApi = (r) => ({
  id: r.id,
  name: r.name,
  type: r.type,
  icon: r.icon,
  isDefault: r.is_default === 't' || r.is_default === true,
});

const nameTaken = () =>
  new AppError(409, 'CATEGORY_NAME_TAKEN', 'A category with this name already exists.');

export function validateCreate(input) {
  const f = {};
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length < 1 || name.length > 50) f.name = 'Name must be 1-50 characters.';
  if (!TYPES.includes(input.type)) f.type = 'Choose income or expense.';
  if (input.icon != null && String(input.icon).length > 50) f.icon = 'Icon is too long.';
  if (Object.keys(f).length) throw validation(f);
  return { name, type: input.type, icon: input.icon ?? null };
}

export function validateRename(input) {
  const f = {};
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length < 1 || name.length > 50) f.name = 'Name must be 1-50 characters.';
  if (Object.keys(f).length) throw validation(f);
  return { name };
}

export async function listCategories({ pool }, user) {
  const rows = await categories.listVisible(pool, user.id);
  return rows.map(toApi);
}

export async function createCategory({ pool }, user, input) {
  const clean = validateCreate(input);

  const existing = await categories.findVisibleByName(
    pool, user.id, clean.name, clean.type);
  if (existing) throw nameTaken();

  try {
    const row = await categories.insert(pool, user.id, clean);
    return { id: row.id, name: row.name, type: row.type, icon: row.icon, isDefault: false };
  } catch (err) {
    if (err.code === '23505') throw nameTaken();
    throw err;
  }
}

export async function renameCategory({ pool }, user, id, input) {
  if (!isUuid(id)) throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  const clean = validateRename(input);

  return withTransaction(pool, async (db) => {
    const cat = await categories.findVisible(db, user.id, id);
    if (!cat) throw new AppError(404, 'NOT_FOUND', 'Category not found.');
    if (cat.user_id === null) {
      throw new AppError(403, 'FORBIDDEN', 'Default categories cannot be changed.');
    }

    const dup = await categories.findVisibleByName(
      db, user.id, clean.name, cat.type, id);
    if (dup) throw nameTaken();

    const row = await categories.rename(db, user.id, id, clean.name);
    return { id: row.id, name: row.name, type: row.type, icon: row.icon, isDefault: false };
  });
}

export async function removeCategory({ pool }, user, id, replacementId) {
  if (!isUuid(id)) throw new AppError(404, 'NOT_FOUND', 'Category not found.');

  return withTransaction(pool, async (db) => {
    const cat = await categories.findVisible(db, user.id, id);
    if (!cat) throw new AppError(404, 'NOT_FOUND', 'Category not found.');
    if (cat.user_id === null) {
      throw new AppError(403, 'FORBIDDEN', 'Default categories cannot be changed.');
    }

    const used = await categories.countTransactions(db, user.id, id);
    if (used > 0) {
      if (!replacementId) {
        throw new AppError(
          422,
          'CATEGORY_REPLACEMENT_REQUIRED',
          'Choose a replacement category.');
      }
      const repl = isUuid(replacementId)
        ? await categories.findVisible(db, user.id, replacementId)
        : null;
      if (!repl || repl.id === id || repl.type !== cat.type) {
        throw validation({
          replacementId: 'Choose a different category of the same type.',
        });
      }
      await categories.reassignTransactions(db, user.id, id, replacementId);
    }
    await categories.remove(db, user.id, id);
  });
}