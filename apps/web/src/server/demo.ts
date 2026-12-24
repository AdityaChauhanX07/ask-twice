import { randomUUID } from 'node:crypto';
import {
  type Locale,
  type ReplyTemplate,
  renderCheck,
  renderReply,
  renderReview,
} from '@ask-twice/core';
import {
  audit,
  checks,
  families,
  linkToken,
  members,
  outboundMessages,
  users,
} from '@ask-twice/db';
import { and, desc, eq, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { findCase, historyOf } from './cases';
import { database } from './db';
import { env } from './env';
import { saveUser } from './families';
import { createInbox } from './inbox';
import { originalMessage } from './message';
import { latestMessages, sendMessage } from './parents';
import type { SignIn } from './sign-in';

const parents = alias(members, 'parents');

/** The made-up mother this visitor is the son of, or null if they haven't sent anything yet. */
async function findSunita({ sub, passkeyId }: SignIn) {
  if (!passkeyId) return null;
  const { db } = await database();
  const [found] = await db
    .select({ sunita: parents })
    .from(families)
    .innerJoin(members, and(eq(members.familyId, families.id), eq(members.role, 'contact')))
    .innerJoin(users, eq(users.id, members.userId))
    .innerJoin(parents, and(eq(parents.familyId, families.id), eq(parents.role, 'parent')))
    .where(and(families.isSandbox, eq(users.ssoSub, sub), eq(members.passkeyId, passkeyId)));
  return found?.sunita ?? null;
}

async function inventSunita({ sub, email, passkeyId }: SignIn, locale: Locale) {
  const inbox = await createInbox('demo', 'Sunita demo');
  if (!inbox) return null;
  const { db } = await database();
  return db.transaction(async (tx) => {
    const familyId = randomUUID();
    await tx.insert(families).values({
      id: familyId,
      name: 'Sunita',
      agentboxdInboxId: inbox.id,
      inboxAddress: inbox.address,
      isSandbox: true,
    });
    const userId = await saveUser(tx, sub, email);
    const rohan = { familyId, userId, passkeyId, email, name: 'Rohan', status: 'active' } as const;
    const [sunita] = await tx
      .insert(members)
      .values([
        // Nothing is ever sent to this address, see the worker's send.ts.
        {
          familyId,
          role: 'parent',
          name: 'Sunita',
          email: 'sunita@example.com',
          locale,
          status: 'active',
        },
        { ...rohan, role: 'guardian' },
        { ...rohan, role: 'contact', relationship: 'son' },
      ])
      .returning();
    await audit(tx, { familyId, actor: 'system', action: 'family.created' });
    return sunita ?? null;
  });
}

/**
 * Sends a message as the visitor's made-up mother, who reads what they last chose. Returns the reason
 * if we can't take it.
 */
export async function sendAsSunita(
  signIn: SignIn,
  locale: Locale,
  text: string,
  pictures: Buffer[],
) {
  if (!signIn.passkeyId) throw new Error('The demo needs a passkey');
  const sunita = (await findSunita(signIn)) ?? (await inventSunita(signIn, locale));
  if (!sunita) return { problem: 'no_inboxes' };
  if (sunita.locale !== locale) {
    const { db } = await database();
    await db.update(members).set({ locale }).where(eq(members.id, sunita.id));
  }
  return sendMessage(sunita, text, pictures);
}

/** Both sides of the last message: what Sunita is told, and what the visitor gets as Rohan. */
export async function latestRun(signIn: SignIn) {
  const sunita = await findSunita(signIn);
  const [latest] = sunita ? await latestMessages(sunita) : [];
  const found = sunita && latest && (await findCase(sunita.familyId, latest.id));
  if (!found) return null;

  const [message, history, email] = await Promise.all([
    originalMessage(found.message),
    historyOf(found),
    emailToRohan(found),
  ]);
  return {
    found,
    message,
    entries: history.entries,
    email,
    waiting: latest.waiting,
    template: latest.template,
    spokenTo: latest.spokenTo,
    reply: latest.reply,
    inEnglish: inEnglish(latest.template, found),
  };
}

type Found = NonNullable<Awaited<ReturnType<typeof findCase>>>;

const inEnglish = (template: ReplyTemplate, { case: current, claimed, closer }: Found) =>
  renderReply(template, 'en', {
    ...current,
    claimed: claimed?.name ?? null,
    by: closer?.name ?? null,
  });

/** The email that asks Rohan to act, with the page it links to. */
async function emailToRohan({ case: { id, familyId, requestType }, parent }: Found) {
  const { db } = await database();
  const [sent] = await db
    .select({
      checkId: outboundMessages.checkId,
      answer: checks.answer,
      status: outboundMessages.status,
      providerMessageId: outboundMessages.providerMessageId,
      sentAt: outboundMessages.createdAt,
    })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId))
    .leftJoin(checks, eq(checks.id, outboundMessages.checkId))
    .where(and(eq(outboundMessages.caseId, id), ne(members.role, 'parent')))
    .orderBy(desc(outboundMessages.createdAt))
    .limit(1);
  if (!sent) return null;
  const { checkId, answer, status, providerMessageId, sentAt } = sent;
  const url = checkId
    ? `/check/${linkToken(checkId, env().DATA_ENCRYPTION_KEY)}`
    : `/family/${familyId}/cases/${id}`;
  const about = { parent: parent.name, url };
  const { subject } = checkId
    ? renderCheck('en', 'Rohan', { ...about, claimed: null, requestType: requestType ?? 'none' })
    : renderReview('en', 'Rohan', about);
  // Past the first few, the worker leaves a demo's emails to this page.
  const pageOnly = status === 'sent' && providerMessageId === null;
  return {
    subject,
    url,
    sentAt,
    answered: answer !== null,
    mailed: providerMessageId !== null,
    pageOnly,
  };
}
