import { settle } from '@ask-twice/core';
import {
  attachments,
  audit,
  cases,
  type checkAnswer,
  checks,
  enqueue,
  hashToken,
  members,
  messages,
  queueEmail,
  unseal,
  users,
} from '@ask-twice/db';
import { and, eq, gt, isNull, like } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { database } from './db';
import { env } from './env';
import type { SignIn } from './sign-in';

type Account = Pick<SignIn, 'sub' | 'passkeyId'>;
export type CheckAnswer = (typeof checkAnswer.enumValues)[number];

const parents = alias(members, 'parents');
const claimedMembers = alias(members, 'claimed');

/** The check behind a link, if the person it was sent to signed in with a passkey we know. */
export async function findCheck(token: string, { sub, passkeyId }: Account) {
  if (!passkeyId) return null;
  const { db } = await database();
  const [found] = await db
    .select({
      check: checks,
      case: cases,
      message: messages,
      parent: parents,
      claimed: claimedMembers,
    })
    .from(checks)
    .innerJoin(members, eq(members.id, checks.memberId))
    .innerJoin(users, eq(users.id, members.userId))
    .innerJoin(cases, eq(cases.id, checks.caseId))
    .innerJoin(messages, eq(messages.id, cases.messageId))
    .innerJoin(parents, eq(parents.id, messages.senderId))
    .innerJoin(claimedMembers, eq(claimedMembers.id, cases.claimedMemberId))
    .where(
      and(
        eq(checks.tokenHash, hashToken(token)),
        eq(users.ssoSub, sub),
        eq(members.passkeyId, passkeyId),
        eq(members.status, 'active'),
      ),
    );
  return found ?? null;
}

type Found = NonNullable<Awaited<ReturnType<typeof findCheck>>>;

// A late answer still counts: the parent has only been told that we couldn't confirm it.
export const isOpen = ({ state }: Pick<Found['case'], 'state'>) =>
  state === 'checking' || state === 'unverified';

/** The forwarded message as the parent got it: its own text and which attachments are pictures. */
export async function originalMessage({ message }: Found) {
  const { db } = await database();
  const screenshots = await db
    .select({ position: attachments.position })
    .from(attachments)
    .where(and(eq(attachments.messageId, message.id), like(attachments.contentType, 'image/%')))
    .orderBy(attachments.position);
  const text =
    message.rawTextEnc && unseal(message.rawTextEnc, message.id, env().DATA_ENCRYPTION_KEY);
  return { text: text?.trim() ?? '', screenshots: screenshots.map(({ position }) => position) };
}

/**
 * Records an answer and, once it settles the case, queues the reply to the parent. Returns false if
 * the check isn't theirs to answer, was answered already or has expired.
 */
export async function answerCheck(token: string, signIn: Account, answer: CheckAnswer) {
  const found = await findCheck(token, signIn);
  if (!found) return false;
  const { check, parent } = found;
  const { db, boss } = await database();

  return db.transaction(async (tx) => {
    // Two relatives can answer at the same moment. The lock makes the second see the first.
    const [current] = await tx.select().from(cases).where(eq(cases.id, check.caseId)).for('update');
    if (!current?.claimedMemberId || !isOpen(current)) return false;

    const recorded = await tx
      .update(checks)
      .set({ answer, answeredSub: signIn.sub, answeredAt: new Date() })
      .where(and(eq(checks.id, check.id), isNull(checks.answer), gt(checks.expiresAt, new Date())))
      .returning({ id: checks.id });
    if (recorded.length === 0) return false;

    // What they were shown goes in the log too, because that is all a yes covers.
    await audit(tx, {
      familyId: current.familyId,
      caseId: current.id,
      actor: `member:${check.memberId}`,
      action: 'check.answered',
      details: {
        answer,
        amountPaise: current.amountPaise,
        destination: current.destination,
        passkey: signIn.passkeyId,
      },
    });

    const answers = await tx.select().from(checks).where(eq(checks.caseId, current.id));
    const outcome = settle(
      answers.flatMap((row) => (row.answer ? { contactId: row.memberId, answer: row.answer } : [])),
      current.claimedMemberId,
    );
    if (outcome === 'waiting') {
      await enqueue(boss, tx, 'escalate', { caseId: current.id, after: check.sequence });
      return true;
    }

    await tx
      .update(cases)
      .set({ state: outcome, closedAt: new Date() })
      .where(eq(cases.id, current.id));
    await queueEmail(boss, tx, {
      caseId: current.id,
      template: outcome,
      checkId: check.id,
      to: parent,
    });
    return true;
  });
}
