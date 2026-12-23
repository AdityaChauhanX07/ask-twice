import {
  render,
  renderChange,
  renderCheck,
  renderInvite,
  renderReview,
  renderScam,
  renderUnverified,
  renderVerdict,
} from '@ask-twice/core';
import {
  audit,
  auditEvents,
  cases,
  checks,
  families,
  invites,
  type Jobs,
  linkToken,
  members,
  messages,
  outboundMessages,
} from '@ask-twice/db';
import { and, asc, eq, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Deps } from './deps.ts';

type Queued = {
  outbound: typeof outboundMessages.$inferSelect;
  to: typeof members.$inferSelect;
  family: typeof families.$inferSelect;
};

/** `replyTo` is the parent's own message, when there is one to answer in the same thread. */
type Written = { subject: string; text: string; replyTo?: string };

/** Delivers one queued email. A retry after a crash reuses the idempotency key, so nobody gets it twice. */
export async function send(deps: Deps, { outboundId }: Jobs['send']) {
  const { db, mail } = deps;
  const [queued] = await db
    .select({ outbound: outboundMessages, to: members, family: families })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId))
    .innerJoin(families, eq(families.id, members.familyId))
    .where(eq(outboundMessages.id, outboundId));
  if (!queued || queued.outbound.status === 'sent') return;

  const { outbound, to, family } = queued;
  const { replyTo, ...written } = await write(deps, queued);
  const email = {
    inboxId: family.agentboxdInboxId,
    to: to.email,
    idempotencyKey: outbound.idempotencyKey,
    ...written,
  };
  const providerMessageId = replyTo
    ? await mail.reply({ ...email, messageId: replyTo })
    : await mail.send(email);

  await db.transaction(async (tx) => {
    await tx
      .update(outboundMessages)
      .set({ status: 'sent', sentAt: new Date(), providerMessageId })
      .where(eq(outboundMessages.id, outboundId));
    await audit(tx, {
      familyId: family.id,
      caseId: outbound.caseId ?? undefined,
      actor: 'system',
      action: 'email.sent',
      details: { template: outbound.template, to: to.id },
    });
  });
}

function write(deps: Deps, queued: Queued): Promise<Written> {
  switch (queued.outbound.template) {
    case 'invite':
      return writeInvite(deps, queued);
    case 'member_added':
    case 'member_removed':
    case 'member_joined':
      return writeChange(deps, queued, queued.outbound.template);
    default:
      return writeAboutCase(deps, queued, queued.outbound.template);
  }
}

const parents = alias(members, 'parents');
const claimedMembers = alias(members, 'claimed');
const relatives = alias(members, 'relatives');
const closers = alias(members, 'closers');

type FamilyTemplate = 'invite' | Parameters<typeof renderChange>[2]['what'];
type CaseTemplate = Exclude<Queued['outbound']['template'], FamilyTemplate>;

async function writeAboutCase(
  { db, dataKey, appUrl }: Deps,
  { outbound, to, family }: Queued,
  template: CaseTemplate,
): Promise<Written> {
  const [about] = await db
    .select({
      case: cases,
      parent: parents.name,
      claimed: claimedMembers.name,
      relative: relatives.name,
      closedBy: closers.name,
      messageId: messages.providerMessageId,
    })
    .from(outboundMessages)
    .innerJoin(cases, eq(cases.id, outboundMessages.caseId))
    .innerJoin(messages, eq(messages.id, cases.messageId))
    .innerJoin(parents, eq(parents.id, messages.senderId))
    .leftJoin(claimedMembers, eq(claimedMembers.id, cases.claimedMemberId))
    .leftJoin(checks, eq(checks.id, outboundMessages.checkId))
    .leftJoin(relatives, eq(relatives.id, checks.memberId))
    .leftJoin(closers, eq(closers.id, cases.closedBy))
    .where(eq(outboundMessages.id, outbound.id));
  if (!about) throw new Error(`${template} email ${outbound.id} has no case`);

  const { case: current, parent, claimed, relative, closedBy, messageId } = about;
  const { locale, checkId } = outbound;
  const replyTo = messageId;
  switch (template) {
    case 'unverified':
      return { replyTo, ...renderUnverified(locale, to.name, claimed) };
    case 'review':
      return renderReview(locale, to.name, {
        parent,
        url: new URL(`/family/${family.id}/cases/${current.id}`, appUrl).href,
      });
    case 'scam':
      if (!closedBy) throw new Error(`scam email ${outbound.id} has no guardian`);
      return { replyTo, ...renderScam(locale, to.name, closedBy) };
    case 'check':
    case 'confirmed':
    case 'denied': {
      if (!checkId || !relative || !claimed) {
        throw new Error(`${template} email ${outbound.id} has no check`);
      }
      if (template !== 'check') {
        const verdict = { relative, claimed, ...current };
        return { replyTo, ...renderVerdict(template, locale, to.name, verdict) };
      }
      return renderCheck(locale, to.name, {
        parent,
        claimed: current.claimedMemberId === to.id ? null : claimed,
        requestType: current.requestType ?? 'none',
        url: new URL(`/check/${linkToken(checkId, dataKey)}`, appUrl).href,
      });
    }
    default:
      return { replyTo, ...render(template, locale, to.name) };
  }
}

async function writeInvite(
  { db, dataKey, appUrl }: Deps,
  { outbound, to, family }: Queued,
): Promise<Written> {
  const { inviteId, locale } = outbound;
  const [guardian] = inviteId
    ? await db
        .select({ name: members.name })
        .from(invites)
        .innerJoin(members, eq(members.id, invites.invitedBy))
        .where(eq(invites.id, inviteId))
    : [];
  if (!inviteId || !guardian) throw new Error(`invite email ${outbound.id} has no invite`);

  const familyParents = await db
    .select({ name: members.name })
    .from(members)
    .where(
      and(
        eq(members.familyId, family.id),
        eq(members.role, 'parent'),
        ne(members.status, 'removed'),
      ),
    )
    .orderBy(asc(members.createdAt));
  return renderInvite(locale, to.name, {
    role: to.role,
    guardian: guardian.name,
    parents: familyParents.map(({ name }) => name),
    inboxAddress: family.inboxAddress,
    url: new URL(`/join/${linkToken(inviteId, dataKey)}`, appUrl).href,
  });
}

async function writeChange(
  { db }: Deps,
  { outbound, to }: Queued,
  what: Exclude<FamilyTemplate, 'invite'>,
): Promise<Written> {
  const [event] = outbound.auditEventId
    ? await db.select().from(auditEvents).where(eq(auditEvents.id, outbound.auditEventId))
    : [];
  const byId = event?.actor.replace('member:', '');
  const named = (id: unknown) =>
    db
      .select()
      .from(members)
      .where(and(eq(members.familyId, to.familyId), eq(members.id, String(id))));
  const [[by], [member]] = await Promise.all([named(byId), named(event?.details.member)]);
  if (!by || !member) throw new Error(`${what} email ${outbound.id} has no change to report`);
  return renderChange(outbound.locale, to.name, { what, by: by.name, member });
}
