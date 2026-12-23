import { render } from '@ask-twice/core';
import {
  audit,
  cases,
  families,
  type Jobs,
  members,
  messages,
  outboundMessages,
} from '@ask-twice/db';
import { eq } from 'drizzle-orm';
import type { Deps } from './deps.ts';

/** Delivers one queued reply. A retry after a crash reuses the idempotency key, so nobody gets it twice. */
export async function send({ db, mail }: Deps, { outboundId }: Jobs['send']) {
  const [queued] = await db
    .select({
      outbound: outboundMessages,
      to: members.email,
      name: members.name,
      familyId: families.id,
      inboxId: families.agentboxdInboxId,
      messageId: messages.providerMessageId,
    })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId))
    .innerJoin(cases, eq(cases.id, outboundMessages.caseId))
    .innerJoin(messages, eq(messages.id, cases.messageId))
    .innerJoin(families, eq(families.id, cases.familyId))
    .where(eq(outboundMessages.id, outboundId));
  if (!queued || queued.outbound.status === 'sent') return;

  const { outbound, familyId, name, ...recipient } = queued;
  const providerMessageId = await mail.reply({
    ...recipient,
    ...render(outbound.template, outbound.locale, name),
    idempotencyKey: outbound.idempotencyKey,
  });

  await db.transaction(async (tx) => {
    await tx
      .update(outboundMessages)
      .set({ status: 'sent', sentAt: new Date(), providerMessageId })
      .where(eq(outboundMessages.id, outboundId));
    await audit(tx, {
      familyId,
      caseId: outbound.caseId,
      actor: 'system',
      action: 'reply.sent',
      details: { template: outbound.template, to: outbound.memberId },
    });
  });
}
