import { randomUUID } from 'node:crypto';
import { type Decision, decide, extractionSchema, quotedClaim } from '@ask-twice/core';
import {
  audit,
  cases,
  checks,
  checkToken,
  enqueue,
  extractions,
  hashToken,
  type Jobs,
  members,
  messages,
  outboundMessages,
} from '@ask-twice/db';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Deps } from './deps.ts';
import { readableText } from './text.ts';

// The parent has been told to expect an answer within this time.
const checkMinutes = 20;

const nextState = {
  trusted_contact: 'checking',
  guardian_review: 'guardian_review',
  none_needed: 'closed',
  unreadable: 'closed',
} as const satisfies Record<Decision['route'], string>;

/**
 * Acts on the policy's decision. Also where a message ends up when `extract` has failed for good:
 * with no extraction to go on, the policy sends it to a guardian.
 */
export async function route({ db, boss, mail, dataKey }: Deps, { messageId }: Jobs['route']) {
  const [found] = await db
    .select({ message: messages, caseId: cases.id, parent: members })
    .from(messages)
    .innerJoin(cases, eq(cases.messageId, messages.id))
    .innerJoin(members, eq(members.id, messages.senderId))
    .where(eq(messages.id, messageId));
  if (!found) return;
  const { message, caseId, parent } = found;

  const [extracted] = await db
    .select({ output: extractions.output })
    .from(extractions)
    .where(and(eq(extractions.messageId, messageId), extractions.schemaValid))
    .orderBy(desc(extractions.createdAt))
    .limit(1);
  const extraction = extracted ? extractionSchema.parse(extracted.output) : null;
  const contacts = await db
    .select()
    .from(members)
    .where(
      and(
        eq(members.familyId, message.familyId),
        eq(members.role, 'contact'),
        eq(members.status, 'active'),
        isNotNull(members.userId),
      ),
    );
  // Agentboxd adds its ai: labels up to a minute after the message arrives.
  const { labels } = await mail.read(message.providerMessageId);
  const { text, partlyUnread } = await readableText(db, message, dataKey);

  const decision = decide({ text, partlyUnread, labels, extraction, contacts });
  const claim = extraction && quotedClaim(extraction, text);
  const state = nextState[decision.route];

  await db.transaction(async (tx) => {
    const routed = await tx
      .update(cases)
      .set({
        state,
        route: decision.route,
        claimedMemberId: decision.route === 'trusted_contact' ? decision.ask[0].id : null,
        requestType: extraction?.request_type,
        amountPaise: claim?.amount && Math.round(claim.amount * 100),
        destinationKind: claim?.destination?.kind,
        destination: claim?.destination?.value,
        flags: Object.entries(extraction?.signals ?? {}).flatMap(([name, on]) => (on ? name : [])),
        closedAt: state === 'closed' ? new Date() : null,
      })
      .where(and(eq(cases.id, caseId), eq(cases.state, 'reading')))
      .returning({ id: cases.id });
    if (routed.length === 0) return;

    await tx.update(messages).set({ labels }).where(eq(messages.id, messageId));
    await audit(tx, {
      familyId: message.familyId,
      caseId,
      actor: 'system',
      action: 'case.routed',
      details: {
        route: decision.route,
        reason: decision.route === 'guardian_review' ? decision.reason : null,
      },
    });

    const outboundId = randomUUID();
    if (decision.route === 'trusted_contact') {
      const [contact] = decision.ask;
      const checkId = randomUUID();
      await tx.insert(checks).values({
        id: checkId,
        caseId,
        memberId: contact.id,
        sequence: 1,
        tokenHash: hashToken(checkToken(checkId, dataKey)),
        expiresAt: new Date(Date.now() + checkMinutes * 60_000),
      });
      await tx.insert(outboundMessages).values({
        id: outboundId,
        caseId,
        memberId: contact.id,
        template: 'check',
        locale: contact.locale,
        checkId,
        idempotencyKey: `${checkId}:check`,
      });
      await enqueue(boss, tx, 'send', { outboundId });
    } else if (decision.route !== 'guardian_review') {
      await tx.insert(outboundMessages).values({
        id: outboundId,
        caseId,
        memberId: parent.id,
        template: decision.reply,
        locale: parent.locale,
        idempotencyKey: `${caseId}:${decision.reply}`,
      });
      await enqueue(boss, tx, 'send', { outboundId });
    }
  });
}
