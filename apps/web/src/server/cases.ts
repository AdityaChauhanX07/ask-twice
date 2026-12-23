import { extractionSchema, type ReviewReason } from '@ask-twice/core';
import {
  audit,
  auditEvents,
  canAnswer,
  cases,
  type Db,
  enqueue,
  extractions,
  findBrokenLink,
  members,
  messages,
  queueEmail,
  type Tx,
} from '@ask-twice/db';
import { and, asc, count, desc, eq, isNull, max } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { database } from './db';
import type { Member } from './families';
import { describe } from './timeline';

export const casesShown = 50;
const replyMinutes = 20;

const parents = alias(members, 'parents');
const claimedMembers = alias(members, 'claimed');
const closers = alias(members, 'closers');

const withPeople = (db: Db) =>
  db
    .select({
      case: cases,
      message: messages,
      parent: parents,
      claimed: claimedMembers,
      closer: closers,
    })
    .from(cases)
    .innerJoin(messages, eq(messages.id, cases.messageId))
    .innerJoin(parents, eq(parents.id, messages.senderId))
    .leftJoin(claimedMembers, eq(claimedMembers.id, cases.claimedMemberId))
    .leftJoin(closers, eq(closers.id, cases.closedBy));

export async function latestCases(familyId: string) {
  const { db } = await database();
  return withPeople(db)
    .where(eq(cases.familyId, familyId))
    .orderBy(desc(cases.createdAt))
    .limit(casesShown);
}

/** A case of this family, or null if there is none with this id. */
export async function findCase(familyId: string, caseId: string) {
  if (!z.uuid().safeParse(caseId).success) return null;
  const { db } = await database();
  const [found] = await withPeople(db).where(
    and(eq(cases.id, caseId), eq(cases.familyId, familyId)),
  );
  return found ?? null;
}

type Found = NonNullable<Awaited<ReturnType<typeof findCase>>>;

/** What happened in a case so far, and whether the family's log still adds up. */
export async function historyOf({ case: { id, familyId }, parent }: Found) {
  const { db } = await database();
  const [events, everyone, brokenAt] = await Promise.all([
    db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.familyId, familyId), eq(auditEvents.caseId, id)))
      .orderBy(asc(auditEvents.id)),
    db
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(eq(members.familyId, familyId)),
    findBrokenLink(db, familyId),
  ]);
  const names = new Map(everyone.map((member) => [member.id, member.name]));
  const reason = events.find(({ action }) => action === 'case.routed')?.details.reason;
  return {
    entries: events.map((event) => ({
      id: event.id,
      at: event.createdAt,
      text: describe(event, (memberId) => names.get(memberId) ?? 'someone', parent.name),
    })),
    reason: (reason ?? null) as ReviewReason | null,
    intact: brokenAt === null,
  };
}

/** Who the message says it's from, in the model's words. */
export async function claimedIdentity(messageId: string) {
  const { db } = await database();
  const [read] = await db
    .select({ output: extractions.output })
    .from(extractions)
    .where(and(eq(extractions.messageId, messageId), extractions.schemaValid))
    .orderBy(desc(extractions.createdAt))
    .limit(1);
  return read ? extractionSchema.parse(read.output).claimed_identity : null;
}

export async function contactsToAsk(familyId: string) {
  const { db } = await database();
  return db
    .select({ id: members.id, name: members.name })
    .from(members)
    .where(canAnswer(familyId))
    .orderBy(asc(members.priority), asc(members.createdAt));
}

/** Addresses that wrote to the family but belong to none of its parents. We never answer them. */
export async function unknownSenders(familyId: string) {
  const { db } = await database();
  const last = max(messages.receivedAt);
  return db
    .select({ email: messages.fromEmail, times: count(), last })
    .from(messages)
    .where(and(eq(messages.familyId, familyId), isNull(messages.senderId)))
    .groupBy(messages.fromEmail)
    .orderBy(desc(last))
    .limit(5);
}

type State = typeof cases.$inferSelect.state;
const unsettled: State[] = ['reading', 'checking', 'guardian_review', 'unverified'];
export const isUnsettled = ({ state }: { state: State }) => unsettled.includes(state);

/** Tells the parent it's a scam. A guardian can do this at any point until somebody has answered. */
export function callScam(guardian: Member, caseId: string) {
  return change(guardian, caseId, unsettled, async (tx, boss, parent) => {
    await tx
      .update(cases)
      .set({ state: 'denied', closedAt: new Date(), closedBy: guardian.id })
      .where(eq(cases.id, caseId));
    await log(tx, guardian, caseId, 'case.called_scam');
    await queueEmail(boss, tx, { caseId, template: 'scam', to: parent });
  });
}

/** For when the guardian has sorted it out on the phone. The parent gets no further email. */
export function closeCase(guardian: Member, caseId: string) {
  return change(guardian, caseId, ['guardian_review'], async (tx) => {
    await tx
      .update(cases)
      .set({ state: 'closed', closedAt: new Date(), closedBy: guardian.id })
      .where(eq(cases.id, caseId));
    await log(tx, guardian, caseId, 'case.closed');
  });
}

/** Has the person a guardian recognised in the message asked about it. */
export function askContact(guardian: Member, caseId: string, contactId: string) {
  return change(guardian, caseId, ['guardian_review'], async (tx, boss) => {
    const [contact] = await tx
      .select({ id: members.id })
      .from(members)
      .where(and(canAnswer(guardian.familyId), eq(members.id, contactId)));
    if (!contact) return;
    await tx
      .update(cases)
      .set({ state: 'checking', claimedMemberId: contact.id })
      .where(eq(cases.id, caseId));
    await log(tx, guardian, caseId, 'case.assigned', { to: contact.id });
    await enqueue(boss, tx, 'escalate', { caseId, after: 0 });
    // The first deadline may have passed while the case was waiting for the guardian.
    const startAfter = new Date(Date.now() + replyMinutes * 60_000);
    await enqueue(boss, tx, 'timeout', { caseId }, { startAfter });
  });
}

type Boss = Awaited<ReturnType<typeof database>>['boss'];

/** Does nothing if the case has moved on since the guardian loaded the page. */
async function change(
  { familyId }: Member,
  caseId: string,
  from: State[],
  act: (tx: Tx, boss: Boss, parent: Member) => Promise<void>,
) {
  const { db, boss } = await database();
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ state: cases.state, messageId: cases.messageId })
      .from(cases)
      .where(and(eq(cases.id, caseId), eq(cases.familyId, familyId)))
      .for('update');
    if (!current || !from.includes(current.state)) return;
    const [sent] = await tx
      .select({ parent: members })
      .from(messages)
      .innerJoin(members, eq(members.id, messages.senderId))
      .where(eq(messages.id, current.messageId));
    if (sent) await act(tx, boss, sent.parent);
  });
}

const log = (
  tx: Tx,
  { id, familyId }: Member,
  caseId: string,
  action: string,
  details?: Record<string, string>,
) => audit(tx, { familyId, caseId, actor: `member:${id}`, action, details });
