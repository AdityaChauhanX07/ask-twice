import {
  letter,
  renderChange,
  renderCheck,
  renderFarewell,
  renderInvite,
  renderLimit,
  renderReply,
  renderReview,
} from '@ask-twice/core';
import {
  audit,
  auditEvents,
  cases,
  families,
  invites,
  type Jobs,
  linkToken,
  maxMessagesPerDay,
  members,
  messages,
  outboundMessages,
} from '@ask-twice/db';
import { and, asc, count, desc, eq, gt, isNotNull, ne, sql } from 'drizzle-orm';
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
  const { db } = deps;
  const [queued] = await db
    .select({ outbound: outboundMessages, to: members, family: families })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId))
    .innerJoin(families, eq(families.id, members.familyId))
    .where(eq(outboundMessages.id, outboundId));
  if (!queued || queued.outbound.status === 'sent') return;

  const { outbound, to, family } = queued;
  const providerMessageId = (await staysOnPage(deps, queued)) ? null : await deliver(deps, queued);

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

// Agentboxd's free plan sends 100 emails a day. The rest are for real families.
const maxDemoEmails = { perVisitor: 3, perDay: 60 };

/** The demo page shows a demo family's emails, so not all of them have to be sent. */
async function staysOnPage({ db }: Deps, { family, to }: Queued) {
  if (!family.isSandbox) return false;
  // The parent is made up.
  if (to.role === 'parent') return true;
  const yesterday = new Date(Date.now() - 24 * 60 * 60_000);
  const [sent] = await db
    .select({
      today: count(),
      toVisitor: sql<number>`count(*) filter (where ${members.familyId} = ${family.id})`.mapWith(
        Number,
      ),
    })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId))
    .innerJoin(families, eq(families.id, members.familyId))
    .where(
      and(
        families.isSandbox,
        isNotNull(outboundMessages.providerMessageId),
        gt(outboundMessages.sentAt, yesterday),
      ),
    );
  return (
    sent !== undefined &&
    (sent.toVisitor >= maxDemoEmails.perVisitor || sent.today >= maxDemoEmails.perDay)
  );
}

async function deliver(deps: Deps, queued: Queued): Promise<string> {
  const { replyTo, ...written } = await write(deps, queued);
  const email = {
    inboxId: queued.family.agentboxdInboxId,
    to: queued.to.email,
    idempotencyKey: queued.outbound.idempotencyKey,
    ...written,
  };
  return replyTo ? deps.mail.reply({ ...email, messageId: replyTo }) : deps.mail.send(email);
}

/** The last few emails this member got from us, as we wrote them. */
export async function lettersTo(
  deps: Deps,
  to: Queued['to'],
  family: Queued['family'],
): Promise<string[]> {
  const sent = await deps.db
    .select()
    .from(outboundMessages)
    .where(and(eq(outboundMessages.memberId, to.id), isNotNull(outboundMessages.providerMessageId)))
    .orderBy(desc(outboundMessages.sentAt))
    .limit(10);
  const written = await Promise.all(sent.map((outbound) => write(deps, { outbound, to, family })));
  return written.map(({ text }) => text);
}

async function write(deps: Deps, queued: Queued): Promise<Written> {
  switch (queued.outbound.template) {
    case 'invite':
      return writeInvite(deps, queued);
    case 'member_added':
    case 'member_removed':
    case 'member_joined':
      return writeChange(deps, queued, queued.outbound.template);
    case 'family_deleted':
      return writeFarewell(deps, queued);
    case 'too_many':
      return renderLimit(queued.outbound.locale, queued.to.name, maxMessagesPerDay);
    default:
      return writeAboutCase(deps, queued, queued.outbound.template);
  }
}

const parents = alias(members, 'parents');
const claimedMembers = alias(members, 'claimed');
const closers = alias(members, 'closers');
const guardians = alias(members, 'guardians');
const madeBy = sql`'member:' || ${guardians.id} = ${auditEvents.actor}`;

type ChangeTemplate = Parameters<typeof renderChange>[2]['what'];
type CaseTemplate = Exclude<
  Queued['outbound']['template'],
  ChangeTemplate | 'invite' | 'family_deleted' | 'too_many'
>;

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
      closedBy: closers.name,
      messageId: messages.providerMessageId,
    })
    .from(outboundMessages)
    .innerJoin(cases, eq(cases.id, outboundMessages.caseId))
    .innerJoin(messages, eq(messages.id, cases.messageId))
    .innerJoin(parents, eq(parents.id, messages.senderId))
    .leftJoin(claimedMembers, eq(claimedMembers.id, cases.claimedMemberId))
    .leftJoin(closers, eq(closers.id, cases.closedBy))
    .where(eq(outboundMessages.id, outbound.id));
  if (!about) throw new Error(`${template} email ${outbound.id} has no case`);

  const { case: current, parent, claimed, closedBy, messageId } = about;
  const { locale, checkId } = outbound;
  switch (template) {
    case 'review':
      return renderReview(locale, to.name, {
        parent,
        url: new URL(`/family/${family.id}/cases/${current.id}`, appUrl).href,
      });
    case 'check':
      if (!checkId || !claimed) throw new Error(`check email ${outbound.id} has no check`);
      return renderCheck(locale, to.name, {
        parent,
        claimed: current.claimedMemberId === to.id ? null : claimed,
        requestType: current.requestType ?? 'none',
        url: new URL(`/check/${linkToken(checkId, dataKey)}`, appUrl).href,
      });
    default: {
      const reply = renderReply(template, locale, { ...current, claimed, by: closedBy });
      return {
        replyTo: messageId ?? undefined,
        subject: reply.subject,
        text: letter[locale](to.name, reply.text),
      };
    }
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
  what: ChangeTemplate,
): Promise<Written> {
  const [change] = await db
    .select({ by: guardians.name, member: members })
    .from(auditEvents)
    .innerJoin(guardians, madeBy)
    .innerJoin(members, sql`${members.id}::text = ${auditEvents.details} ->> 'member'`)
    .where(eq(auditEvents.id, outbound.auditEventId ?? 0));
  if (!change) throw new Error(`${what} email ${outbound.id} has no change to report`);
  return renderChange(outbound.locale, to.name, { what, ...change });
}

async function writeFarewell({ db }: Deps, { outbound, to, family }: Queued): Promise<Written> {
  const [deletion] = await db
    .select({ by: guardians.name })
    .from(auditEvents)
    .innerJoin(guardians, madeBy)
    .where(eq(auditEvents.id, outbound.auditEventId ?? 0));
  if (!deletion)
    throw new Error(`farewell email ${outbound.id} doesn't say who deleted the family`);
  const { inboxAddress } = family;
  return renderFarewell(outbound.locale, to.name, { ...deletion, inboxAddress });
}
