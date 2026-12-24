import { randomUUID } from 'node:crypto';
import { type ReplyTemplate, renderReply } from '@ask-twice/core';
import {
  type attachments,
  families,
  maxMessagesPerDay,
  members,
  messages,
  openCase,
  outboundMessages,
  seal,
} from '@ask-twice/db';
import { and, asc, count, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { findCase, isUnsettled, withPeople } from './cases';
import { database } from './db';
import { env } from './env';
import type { Member } from './families';
import { redraw } from './picture';

export const maxPictures = 5;
const messagesShown = 5;

/** The parent of this family with this address, or null. */
export async function findParent(familyId: string, email: string) {
  if (!z.uuid().safeParse(familyId).success) return null;
  const { db } = await database();
  const [found] = await db
    .select({ parent: members, family: families })
    .from(members)
    .innerJoin(families, eq(families.id, members.familyId))
    .where(
      and(
        eq(members.familyId, familyId),
        eq(members.email, email),
        eq(members.role, 'parent'),
        ne(members.status, 'removed'),
      ),
    );
  return found ?? null;
}

/**
 * The families this address is a parent in, by who looks after them. Only ones they have confirmed:
 * a stranger could add them to a family of their own, whose "relatives" would confirm anything.
 */
export async function familiesWithParent(email: string) {
  const { db } = await database();
  const guardians = alias(members, 'guardians');
  return db
    .selectDistinctOn([families.id], { id: families.id, guardian: guardians.name })
    .from(members)
    .innerJoin(families, eq(families.id, members.familyId))
    .innerJoin(
      guardians,
      and(
        eq(guardians.familyId, families.id),
        eq(guardians.role, 'guardian'),
        eq(guardians.status, 'active'),
      ),
    )
    .where(and(eq(members.email, email), eq(members.role, 'parent'), eq(members.status, 'active')))
    .orderBy(families.id, asc(guardians.createdAt));
}

/** Opens a case for a message sent on our page. Returns its id, or why we can't take it. */
export async function sendMessage(parent: Member, text: string, pictures: Buffer[]) {
  const { db, boss } = await database();
  const yesterday = new Date(Date.now() - 24 * 60 * 60_000);
  const [sent] = await db
    .select({ today: count() })
    .from(messages)
    .where(
      and(
        eq(messages.senderId, parent.id),
        isNull(messages.providerMessageId),
        gt(messages.createdAt, yesterday),
      ),
    );
  if (sent && sent.today >= maxMessagesPerDay) return { problem: 'too_often' };

  const { DATA_ENCRYPTION_KEY } = env();
  const messageId = randomUUID();
  const files: (typeof attachments.$inferInsert)[] = [];
  for (const [position, file] of pictures.entries()) {
    const picture = await redraw(file);
    if (!picture) return { problem: 'not_a_picture' };
    const id = randomUUID();
    const imageEnc = seal(picture, id, DATA_ENCRYPTION_KEY);
    files.push({ id, messageId, position, contentType: 'image/webp', imageEnc });
  }

  const caseId = await db.transaction(async (tx) => {
    await tx.insert(messages).values({
      id: messageId,
      familyId: parent.familyId,
      senderId: parent.id,
      fromEmail: parent.email,
      rawTextEnc: seal(text, messageId, DATA_ENCRYPTION_KEY),
      receivedAt: new Date(),
    });
    return openCase(boss, tx, { messageId, parent, files });
  });
  return { caseId };
}

type Row = NonNullable<Awaited<ReturnType<typeof findCase>>>;

/** The parent's latest messages, uploaded or forwarded, with what we last told them about each. */
export async function latestMessages(parent: Member) {
  const { db } = await database();
  const rows = await withPeople(db)
    .where(eq(messages.senderId, parent.id))
    .orderBy(desc(messages.receivedAt))
    .limit(messagesShown);
  return withReplies(rows);
}

export async function findMessage(parent: Member, caseId: string) {
  const found = await findCase(parent.familyId, caseId);
  if (found?.parent.id !== parent.id) return null;
  const [message] = await withReplies([found]);
  return message ?? null;
}

async function withReplies(rows: Row[]) {
  const { db } = await database();
  const told = await db
    .select({ caseId: outboundMessages.caseId, template: outboundMessages.template })
    .from(outboundMessages)
    .innerJoin(members, and(eq(members.id, outboundMessages.memberId), eq(members.role, 'parent')))
    .where(
      inArray(
        outboundMessages.caseId,
        rows.map((row) => row.case.id),
      ),
    )
    .orderBy(asc(outboundMessages.createdAt));
  const last = new Map(told.map(({ caseId, template }) => [caseId, template as ReplyTemplate]));

  return rows.map(({ case: current, message, parent, claimed, closer }) => {
    // Nothing is emailed about an upload until there is an answer, because the page says this.
    const template = last.get(current.id) ?? 'pause';
    const outcome = { ...current, claimed: claimed?.name ?? null, by: closer?.name ?? null };
    return {
      id: current.id,
      sentAt: message.receivedAt,
      template,
      reply: renderReply(template, parent.locale, outcome),
      waiting: isUnsettled(current),
      /** The guardian who sorted it out with them on the phone. We send nothing about that. */
      spokenTo: current.state === 'closed' ? (closer?.name ?? null) : null,
    };
  });
}
