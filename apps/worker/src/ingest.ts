import { randomUUID } from 'node:crypto';
import { bareAddress } from '@ask-twice/core';
import {
  audit,
  type Db,
  families,
  type Jobs,
  maxMessagesPerDay,
  members,
  messages,
  openCase,
  queueEmail,
  seal,
} from '@ask-twice/db';
import { and, count, eq, gt, isNotNull, ne, not } from 'drizzle-orm';
import type { Deps } from './deps.ts';
import { withoutQuotes } from './quotes.ts';
import { lettersTo } from './send.ts';

/** Stores a new message and, if a parent sent it, opens a case and queues the pause reply. */
export async function ingest(deps: Deps, { messageId }: Jobs['ingest']) {
  const { db, boss, mail, log, dataKey } = deps;
  const mailed = await mail.read(messageId);
  const [family] = await db
    .select()
    .from(families)
    .where(and(eq(families.agentboxdInboxId, mailed.inbox_id), not(families.isSandbox)));
  if (!family) {
    log.warn({ messageId, inboxId: mailed.inbox_id }, 'mail for an inbox no family owns');
    return;
  }

  if (mailed.withheld) {
    log.error(
      { messageId },
      'Agentboxd withheld a message: turn off "Agents get only screened mail"',
    );
  }

  const from = bareAddress(mailed.from);
  const [parent] = await db
    .select()
    .from(members)
    .where(
      and(
        eq(members.familyId, family.id),
        eq(members.role, 'parent'),
        // A parent who hasn't confirmed yet may still need us today.
        ne(members.status, 'removed'),
        eq(members.email, from),
      ),
    );
  // An out-of-office reply to one of our own emails must not open a case, or we'd answer it forever.
  const asksUs = parent !== undefined && !mailed.auto_reply;
  // The From line of an email can be forged, and every case costs the model time and us emails.
  const today = parent ? await mailedToday(db, parent.id) : 0;
  const opensCase = asksUs && today < maxMessagesPerDay;
  // extracted_text drops quoted history, which is where a forwarded message sits, so it comes last.
  const whole = mailed.text ?? mailed.extracted_text ?? '';
  const text = opensCase
    ? withoutQuotes(whole, await lettersTo(deps, parent, family), family.inboxAddress)
    : whole;
  const id = randomUUID();

  await db.transaction(async (tx) => {
    const stored = await tx
      .insert(messages)
      .values({
        id,
        familyId: family.id,
        providerMessageId: mailed.id,
        threadId: mailed.thread_id,
        fromEmail: from,
        senderId: parent?.id,
        labels: mailed.labels,
        withheld: mailed.withheld !== undefined,
        rawTextEnc: opensCase && !mailed.withheld ? seal(text, id, dataKey) : null,
        receivedAt: new Date(mailed.received_at ?? mailed.created_at),
      })
      .onConflictDoNothing({ target: messages.providerMessageId })
      .returning({ id: messages.id });
    if (stored.length === 0) return;

    if (!parent) {
      await audit(tx, {
        familyId: family.id,
        actor: 'system',
        action: 'message.unknown_sender',
        details: { from },
      });
      return;
    }
    if (asksUs && today === maxMessagesPerDay) {
      const auditEventId = await audit(tx, {
        familyId: family.id,
        actor: `member:${parent.id}`,
        action: 'message.too_many',
      });
      await queueEmail(boss, tx, { auditEventId, template: 'too_many', to: parent });
    }
    if (!opensCase) return;

    // Withheld mail comes without its attachments, whatever the type says.
    const files = (mailed.attachments ?? []).map((file, position) => ({
      messageId: id,
      providerAttachmentId: file.id,
      contentType: file.content_type,
      position,
    }));
    const caseId = await openCase(boss, tx, { messageId: id, parent, files });
    await queueEmail(boss, tx, { caseId, template: 'pause', to: parent });
  });
}

async function mailedToday(db: Db, senderId: string) {
  const yesterday = new Date(Date.now() - 24 * 60 * 60_000);
  const [mailed] = await db
    .select({ messages: count() })
    .from(messages)
    .where(
      and(
        eq(messages.senderId, senderId),
        isNotNull(messages.providerMessageId),
        gt(messages.createdAt, yesterday),
      ),
    );
  return mailed?.messages ?? 0;
}
