// Adds an email to the outbox. Pass the db client of the surrounding transaction.
export async function enqueueEmail(db, { userId = null, to, template, payload }) {
  await db.query(
    `INSERT INTO outbox_messages (channel, user_id, recipient_email, template_key, payload)
     VALUES ('email', $1, $2, $3, $4)`,
    [userId, to, template, JSON.stringify(payload)]);
}
