import { attachments, families, members, messages, users } from '@ask-twice/db';
import { and, eq, inArray, isNull, lt, not, notExists } from 'drizzle-orm';
import type { Deps } from './deps.ts';

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000);

/** Deletes what we have no more reason to keep. */
export async function purge(deps: Deps) {
  const { db } = deps;
  await deleteOldMessages(deps);
  await db.delete(families).where(and(families.isSandbox, lt(families.createdAt, daysAgo(1))));
  await finishDeletingFamilies(deps);
  // Whoever is in no family any more, demo visitors included.
  const theirs = db.select().from(members).where(eq(members.userId, users.id));
  await db.delete(users).where(notExists(theirs));
}

/**
 * Agentboxd deletes its own copies of the mail. Our key can't, so its workspace is set to keep mail
 * for 7 days as well.
 */
async function deleteOldMessages({ db, log }: Deps) {
  await db.transaction(async (tx) => {
    const old = await tx
      .update(messages)
      .set({ rawTextEnc: null, contentDeletedAt: new Date() })
      .where(and(isNull(messages.contentDeletedAt), lt(messages.receivedAt, daysAgo(7))))
      .returning({ id: messages.id });
    if (old.length === 0) return;
    const ids = old.map(({ id }) => id);
    await tx.delete(attachments).where(inArray(attachments.messageId, ids));
    log.info({ messages: ids.length }, 'deleted old messages');
  });
}

/** Their messages went when the guardian deleted them. This waited until everyone had been told. */
async function finishDeletingFamilies({ db, mail, log }: Deps) {
  const deleted = await db
    .select({ id: families.id, inboxId: families.agentboxdInboxId })
    .from(families)
    .where(and(not(families.isSandbox), lt(families.deletedAt, daysAgo(1))));
  for (const { id, inboxId } of deleted) {
    try {
      await mail.deleteInbox(inboxId);
      await db.delete(families).where(eq(families.id, id));
    } catch (err) {
      log.error({ err, familyId: id }, 'could not finish deleting a family, will try again');
    }
  }
}
