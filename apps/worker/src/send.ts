import {
  render,
  renderCheck,
  renderReview,
  renderUnverified,
  renderVerdict,
} from '@ask-twice/core';
import {
  audit,
  cases,
  checks,
  checkToken,
  families,
  type Jobs,
  members,
  messages,
  outboundMessages,
} from '@ask-twice/db';
import { eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Deps } from './deps.ts';

const parents = alias(members, 'parents');
const claimedMembers = alias(members, 'claimed');
const relatives = alias(members, 'relatives');

/** Delivers one queued email. A retry after a crash reuses the idempotency key, so nobody gets it twice. */
export async function send(deps: Deps, { outboundId }: Jobs['send']) {
  const { db, mail } = deps;
  const [queued] = await db
    .select({
      outbound: outboundMessages,
      case: cases,
      to: members,
      parent: parents.name,
      claimed: claimedMembers.name,
      relative: relatives.name,
      inboxId: families.agentboxdInboxId,
      messageId: messages.providerMessageId,
    })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId))
    .innerJoin(cases, eq(cases.id, outboundMessages.caseId))
    .innerJoin(messages, eq(messages.id, cases.messageId))
    .innerJoin(families, eq(families.id, cases.familyId))
    .innerJoin(parents, eq(parents.id, messages.senderId))
    .leftJoin(claimedMembers, eq(claimedMembers.id, cases.claimedMemberId))
    .leftJoin(checks, eq(checks.id, outboundMessages.checkId))
    .leftJoin(relatives, eq(relatives.id, checks.memberId))
    .where(eq(outboundMessages.id, outboundId));
  if (!queued || queued.outbound.status === 'sent') return;

  const { outbound, to, inboxId, messageId } = queued;
  const email = {
    inboxId,
    to: to.email,
    idempotencyKey: outbound.idempotencyKey,
    ...write(deps, queued),
  };
  const providerMessageId =
    to.role === 'parent' ? await mail.reply({ ...email, messageId }) : await mail.send(email);

  await db.transaction(async (tx) => {
    await tx
      .update(outboundMessages)
      .set({ status: 'sent', sentAt: new Date(), providerMessageId })
      .where(eq(outboundMessages.id, outboundId));
    await audit(tx, {
      familyId: queued.case.familyId,
      caseId: outbound.caseId,
      actor: 'system',
      action: 'email.sent',
      details: { template: outbound.template, to: outbound.memberId },
    });
  });
}

type Queued = {
  outbound: typeof outboundMessages.$inferSelect;
  case: typeof cases.$inferSelect;
  to: typeof members.$inferSelect;
  parent: string;
  claimed: string | null;
  relative: string | null;
};

function write({ dataKey, appUrl }: Deps, queued: Queued) {
  const { outbound, case: current, to, parent, claimed, relative } = queued;
  const { template, locale, checkId } = outbound;
  switch (template) {
    case 'unverified':
      return renderUnverified(locale, to.name, claimed);
    case 'review':
      return renderReview(locale, to.name, parent);
    case 'check':
    case 'confirmed':
    case 'denied': {
      if (!checkId || !relative || !claimed) {
        throw new Error(`${template} email ${outbound.id} has no check`);
      }
      if (template !== 'check') {
        return renderVerdict(template, locale, to.name, { relative, claimed, ...current });
      }
      return renderCheck(locale, to.name, {
        parent,
        claimed: current.claimedMemberId === to.id ? null : claimed,
        requestType: current.requestType ?? 'none',
        url: new URL(`/check/${checkToken(checkId, dataKey)}`, appUrl).href,
      });
    }
    default:
      return render(template, locale, to.name);
  }
}
