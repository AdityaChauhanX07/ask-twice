import { type Decision, decide, extractionSchema, quotedClaim } from '@ask-twice/core';
import {
  audit,
  canAnswer,
  cases,
  extractions,
  type Jobs,
  members,
  messages,
  queueEmail,
} from '@ask-twice/db';
import { and, desc, eq } from 'drizzle-orm';
import { ask } from './checks.ts';
import type { Deps } from './deps.ts';
import { readableText } from './text.ts';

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
export async function route(deps: Deps, { messageId }: Jobs['route']) {
  const { db, boss, mail, dataKey } = deps;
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
  const contacts = await db.select().from(members).where(canAnswer(message.familyId));
  // Agentboxd adds its ai: labels up to a minute after the message arrives.
  const { labels } = message.providerMessageId
    ? await mail.read(message.providerMessageId)
    : message;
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
        amount: claim?.money?.amount,
        currency: claim?.money?.currency,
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

    if (decision.route === 'trusted_contact') {
      await ask(deps, tx, { caseId, contact: decision.ask[0], sequence: 1 });
    } else if (decision.route === 'guardian_review') {
      const guardians = await tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.familyId, message.familyId),
            eq(members.role, 'guardian'),
            eq(members.status, 'active'),
          ),
        );
      for (const guardian of guardians) {
        await queueEmail(boss, tx, { caseId, template: 'review', to: guardian });
      }
    } else {
      await queueEmail(boss, tx, { caseId, template: decision.reply, to: parent });
    }
  });
}
