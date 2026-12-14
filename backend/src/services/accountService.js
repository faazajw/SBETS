import { withTransaction } from '../db/unitOfWork.js';
import { AppError, validation } from '../errors.js';
import { enqueueEmail } from './outbox.js';
import { getUser } from './users.js';

export async function deleteAccount({ pool, identity }, userId, { password, confirm } = {}) {
  if (confirm !== true) throw validation({ confirm: 'Confirm that you want to delete your account.' });
  const user = await getUser(pool, userId);
  if (!(await identity.verifyPassword(user.email, String(password ?? '')))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The password is incorrect.');
  }

  await withTransaction(pool, async (db) => {
    // user_id is NULL on purpose: the email must survive the cascade that removes the user.
    await enqueueEmail(db, {
      userId: null, to: user.email, template: 'account_deleted', payload: { name: user.display_name },
    });
    await db.query(`DELETE FROM users WHERE id = $1`, [userId]);   // ON DELETE CASCADE removes all of the user's data
  });

  try {
    await identity.deleteUser(user.firebase_uid);
  } catch (err) {
    console.error('Orphaned Firebase user, delete it manually:', user.firebase_uid, err.message);
  }
}