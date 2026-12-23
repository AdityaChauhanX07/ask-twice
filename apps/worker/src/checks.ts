import { randomUUID } from 'node:crypto';
import {
  audit,
  cases,
  checks,
  checkToken,
  enqueue,
  hashToken,
  type Jobs,
  members,
  messages,
  queueEmail,
  type Tx,
  users,
} from '@ask-twice/db';
import { and, asc, eq, inArray, ne, notInArray } from 'drizzle-orm';
import type { Deps } from './deps.ts';

const linkMinutes = 20;
const escalateMinutes = 10;
/** What the pause reply promises the parent, counted from when their message came in. */
const replyMinutes = 20;

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

/** Contacts who can answer a check: active, with a passkey we recorded when they joined. */
export const canAnswer = (db: Pick<Tx, 'select'>, familyId: string) =>
  and(
    eq(members.familyId, familyId),
    eq(members.role, 'contact'),
    eq(members.status, 'active'),
    inArray(
      members.userId,
      db.select({ id: users.id }).from(users).where(ne(users.passkeyIds, [])),
    ),
  );

type Ask = { caseId: string; contact: typeof members.$inferSelect; sequence: number };

/** Emails a contact a link to answer, and moves on to the next one if they don't use it. */
export async function ask({ boss, dataKey }: Deps, tx: Tx, { caseId, contact, sequence }: Ask) {
  const checkId = randomUUID();
  await tx.insert(checks).values({
    id: checkId,
    caseId,
    memberId: contact.id,
    sequence,
    tokenHash: hashToken(checkToken(checkId, dataKey)),
    expiresAt: minutesFromNow(linkMinutes),
  });
  await queueEmail(boss, tx, { caseId, template: 'check', checkId, to: contact });
  await enqueue(
    boss,
    tx,
    'escalate',
    { caseId, after: sequence },
    { startAfter: minutesFromNow(escalateMinutes) },
  );
}

/** Asks the next contact, because the last one hasn't answered or wasn't sure. */
export async function escalate(deps: Deps, { caseId, after }: Jobs['escalate']) {
  await deps.db.transaction(async (tx) => {
    const current = await lockCase(tx, caseId);
    if (current?.state !== 'checking') return;
    const asked = await tx.select().from(checks).where(eq(checks.caseId, caseId));
    // Someone who wasn't sure has already moved this along.
    if (asked.length !== after) return;

    const alreadyAsked = asked.map((check) => check.memberId);
    const [next] = await tx
      .select()
      .from(members)
      .where(and(canAnswer(tx, current.familyId), notInArray(members.id, alreadyAsked)))
      .orderBy(asc(members.priority), asc(members.createdAt))
      .limit(1);
    if (next) {
      await ask(deps, tx, { caseId, contact: next, sequence: after + 1 });
      await audit(tx, {
        familyId: current.familyId,
        caseId,
        actor: 'system',
        action: 'case.escalated',
        details: { to: next.id },
      });
    } else if (asked.every((check) => check.answer !== null)) {
      // Nobody is left who could still tell us, so there's no point making the parent wait.
      await giveUp(deps, tx, current);
    }
  });
}

export function scheduleTimeout({ boss }: Deps, tx: Tx, caseId: string) {
  return enqueue(boss, tx, 'timeout', { caseId }, { startAfter: minutesFromNow(replyMinutes) });
}

/** Keeps the promise in the pause reply, whatever the case is still waiting for. */
export async function timeout(deps: Deps, { caseId }: Jobs['timeout']) {
  await deps.db.transaction(async (tx) => {
    const current = await lockCase(tx, caseId);
    const waiting = ['reading', 'checking', 'guardian_review'];
    if (current && waiting.includes(current.state)) await giveUp(deps, tx, current);
  });
}

async function lockCase(tx: Tx, caseId: string) {
  const [locked] = await tx.select().from(cases).where(eq(cases.id, caseId)).for('update');
  return locked;
}

async function giveUp({ boss }: Deps, tx: Tx, current: typeof cases.$inferSelect) {
  const { id: caseId, familyId, state } = current;
  // Only a check that ran out is finished. A guardian may still have to look at the others.
  if (state === 'checking') {
    await tx
      .update(cases)
      .set({ state: 'unverified', closedAt: new Date() })
      .where(eq(cases.id, caseId));
  }
  const [parent] = await tx
    .select({ id: members.id, locale: members.locale })
    .from(messages)
    .innerJoin(members, eq(members.id, messages.senderId))
    .where(eq(messages.id, current.messageId));
  if (parent) await queueEmail(boss, tx, { caseId, template: 'unverified', to: parent });
  await audit(tx, {
    familyId,
    caseId,
    actor: 'system',
    action: 'case.unanswered',
    details: { state },
  });
}
