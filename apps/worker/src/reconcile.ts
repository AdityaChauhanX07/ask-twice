import { enqueueIngest, families, messages } from '@ask-twice/db';
import { inArray, not } from 'drizzle-orm';
import type { Deps } from './deps.ts';

const LOOK_BACK_MS = 24 * 60 * 60 * 1000;

/**
 * Picks up mail whose webhook never reached us. Agentboxd's first retry comes after 11 minutes,
 * by which time the parent may have paid.
 */
export async function reconcile({ db, boss, mail, log }: Deps) {
  const owned = await db
    .select({ inboxId: families.agentboxdInboxId })
    .from(families)
    .where(not(families.isSandbox));
  const inboxes = new Set(owned.map((family) => family.inboxId));
  const oldest = Date.now() - LOOK_BACK_MS;

  let cursor: string | undefined;
  do {
    const page = await mail.inbound(cursor);
    const recent = page.data.filter((message) => Date.parse(message.created_at) >= oldest);
    const ids = recent.filter((message) => inboxes.has(message.inbox_id)).map(({ id }) => id);

    const stored = await db
      .select({ id: messages.providerMessageId })
      .from(messages)
      .where(inArray(messages.providerMessageId, ids));
    const seen = new Set(stored.map(({ id }) => id));

    for (const messageId of ids.filter((id) => !seen.has(id))) {
      // Null when the webhook's own job is still in the queue.
      const job = await enqueueIngest(boss, messageId);
      if (job) log.warn({ messageId }, 'picked up mail the webhook missed');
    }

    const reachedOldMail = recent.length < page.data.length;
    cursor = reachedOldMail ? undefined : (page.next_cursor ?? undefined);
  } while (cursor);
}
