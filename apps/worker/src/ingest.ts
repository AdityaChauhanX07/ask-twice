import { randomUUID } from 'node:crypto';
import { bareAddress } from '@ask-twice/core';
import {
  attachments,
  audit,
  cases,
  enqueue,
  families,
  type Jobs,
  members,
  messages,
  outboundMessages,
  seal,
} from '@ask-twice/db';
import { and, eq } from 'drizzle-orm';
import type { Deps } from './deps.ts';

/** Stores a new message and, if a parent sent it, opens a case and queues the pause reply. */
export async function ingest(
  { db, boss, mail, log, dataKey }: Deps,
  { messageId }: Jobs['ingest'],
) {
  const mailed = await mail.read(messageId);
  const [family] = await db
    .select()
    .from(families)
    .where(eq(families.agentboxdInboxId, mailed.inbox_id));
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
        eq(members.status, 'active'),
        eq(members.email, from),
      ),
    );
  // An out-of-office reply to one of our own emails must not open a case, or we'd answer it forever.
  const opensCase = parent !== undefined && !mailed.auto_reply;
  // extracted_text drops quoted history, which is where a forwarded message sits, so it comes last.
  const text = mailed.text ?? mailed.extracted_text ?? '';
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
    if (!opensCase) return;

    // Withheld mail comes without its attachments, whatever the type says.
    const files = mailed.attachments ?? [];
    if (files.length > 0) {
      await tx.insert(attachments).values(
        files.map((file, position) => ({
          messageId: id,
          providerAttachmentId: file.id,
          contentType: file.content_type,
          position,
        })),
      );
    }

    const caseId = randomUUID();
    await tx.insert(cases).values({ id: caseId, familyId: family.id, messageId: id });
    await audit(tx, {
      familyId: family.id,
      caseId,
      actor: `member:${parent.id}`,
      action: 'case.opened',
      details: { attachments: files.length },
    });

    const outboundId = randomUUID();
    await tx.insert(outboundMessages).values({
      id: outboundId,
      caseId,
      memberId: parent.id,
      template: 'pause',
      locale: parent.locale,
      idempotencyKey: `${caseId}:pause`,
    });
    await enqueue(boss, tx, 'send', { outboundId });
    await enqueue(boss, tx, 'extract', { messageId: id });
  });
}
