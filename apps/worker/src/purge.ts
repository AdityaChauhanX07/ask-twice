import { attachments, families, messages } from '@ask-twice/db';
import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { Deps } from './deps.ts';

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000);

/**
 * Deletes what we have no more reason to keep. Agentboxd deletes its own copies of the mail: our key
 * can't, so its workspace is set to keep mail for 7 days as well.
 */
export async function purge({ db, log }: Deps) {
  await db
    .delete(families)
    .where(and(eq(families.isSandbox, true), lt(families.createdAt, daysAgo(1))));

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
