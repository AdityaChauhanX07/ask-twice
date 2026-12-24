import { randomUUID } from 'node:crypto';
import {
  audit,
  families,
  hashToken,
  invites,
  linkToken,
  members,
  messages,
  queueEmail,
  type Tx,
  users,
} from '@ask-twice/db';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { database } from './db';
import { env } from './env';
import type { NewFamily } from './forms';
import { createInbox } from './inbox';
import type { SignIn } from './sign-in';

export type Member = typeof members.$inferSelect;
export type NewMember = Pick<Member, 'role' | 'name' | 'email' | 'locale' | 'relationship'>;

const inviteDays = 7;
const freshMinutes = 10;
// Anyone can sign up, and every member we add gets an email. These keep us from being used for spam.
const maxFamilies = 3;
const maxMembers = 12;
const resendMinutes = 5;

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

/** Changing who is in a family takes a passkey sign-in from the last few minutes. */
export const isFresh = ({ at }: SignIn) => at > minutesAgo(freshMinutes);

/** Sets up a family with its inbox and returns its id, or says why it can't. */
export async function createFamily(signIn: SignIn, { guardian, parent, contacts }: NewFamily) {
  const { sub, email, passkeyId } = signIn;
  if (!passkeyId) throw new Error('A guardian needs a passkey');
  const { db, boss } = await database();
  const [created] = await db
    .select({ families: count() })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .innerJoin(families, eq(families.id, members.familyId))
    .where(
      and(
        eq(users.ssoSub, sub),
        eq(members.role, 'guardian'),
        not(families.isSandbox),
        // Deleted ones count until they are gone, for the same reason removed members do.
        or(eq(members.status, 'active'), isNotNull(families.deletedAt)),
      ),
    );
  if (created && created.families >= maxFamilies) return { problem: 'too_many' };

  const familyId = randomUUID();
  const inbox = await createInbox(familyId, parent.name);
  if (!inbox) return { problem: 'no_inboxes' };
  await db.transaction(async (tx) => {
    await tx.insert(families).values({
      id: familyId,
      name: parent.name,
      agentboxdInboxId: inbox.id,
      inboxAddress: inbox.address,
    });
    // The guardian is usually the child a scammer would pretend to be, so they answer checks too.
    const userId = await saveUser(tx, sub, email);
    const self = {
      familyId,
      userId,
      passkeyId,
      email,
      name: guardian.name,
      locale: guardian.locale,
      status: 'active',
    } as const;
    const [me] = await tx
      .insert(members)
      .values([
        { ...self, role: 'guardian' },
        { ...self, role: 'contact', relationship: guardian.relationship },
      ])
      .returning();
    if (!me) return;
    await audit(tx, { familyId, actor: `member:${me.id}`, action: 'family.created' });

    const others = [
      { ...parent, role: 'parent' as const },
      ...contacts.map((contact, i) => ({ ...contact, role: 'contact' as const, priority: 2 + i })),
    ];
    for (const other of others) {
      const [invited] = await tx
        .insert(members)
        .values({ ...other, familyId })
        // The same address twice, or their own. The page then shows who is really in the family.
        .onConflictDoNothing()
        .returning();
      if (invited) await invite(boss, tx, me, invited);
    }
  });
  return { familyId };
}

export async function familiesOf({ sub, passkeyId }: SignIn) {
  if (!passkeyId) return [];
  const { db } = await database();
  return db
    .select({ id: families.id, name: families.name, address: families.inboxAddress })
    .from(families)
    .innerJoin(members, eq(members.familyId, families.id))
    .innerJoin(users, eq(users.id, members.userId))
    .where(
      and(
        eq(users.ssoSub, sub),
        eq(members.passkeyId, passkeyId),
        eq(members.role, 'guardian'),
        eq(members.status, 'active'),
        not(families.isSandbox),
      ),
    )
    .orderBy(asc(families.createdAt));
}

/**
 * The signed-in person as a guardian of this family, or null if they aren't one. A demo family is
 * found only if the caller asks for it: visitors can handle its cases, but not add people to it.
 */
export async function findGuardian(
  familyId: string,
  { sub, passkeyId }: SignIn,
  { demo = false } = {},
) {
  if (!passkeyId || !z.uuid().safeParse(familyId).success) return null;
  const { db } = await database();
  const [found] = await db
    .select({ guardian: members, family: families })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .innerJoin(families, eq(families.id, members.familyId))
    .where(
      and(
        eq(members.familyId, familyId),
        eq(users.ssoSub, sub),
        eq(members.passkeyId, passkeyId),
        eq(members.role, 'guardian'),
        eq(members.status, 'active'),
        demo ? undefined : not(families.isSandbox),
      ),
    );
  return found ?? null;
}

export async function currentMembers(familyId: string) {
  const { db } = await database();
  return db
    .select()
    .from(members)
    .where(and(eq(members.familyId, familyId), ne(members.status, 'removed')))
    .orderBy(asc(members.role), asc(members.priority), asc(members.createdAt));
}

export async function addMember(guardian: Member, added: NewMember) {
  const { familyId } = guardian;
  const { db, boss } = await database();
  return db.transaction(async (tx) => {
    // Held to the end, so two requests can't both take the last place.
    await tx.select().from(families).where(eq(families.id, familyId)).for('update');
    const everyone = await tx.select().from(members).where(eq(members.familyId, familyId));
    // Removed members count, or adding and removing would send any number of emails.
    if (everyone.length >= maxMembers) return 'full';

    const priority = 1 + Math.max(0, ...everyone.map((member) => member.priority));
    const [member] = await tx
      .insert(members)
      .values({ ...added, familyId, priority })
      .onConflictDoNothing()
      .returning();
    if (!member) return 'already_added';

    await announce(tx, boss, guardian, 'member_added', member);
    await invite(boss, tx, guardian, member);
    return 'added';
  });
}

export async function removeMember(guardian: Member, memberId: string) {
  const { familyId } = guardian;
  const { db, boss } = await database();
  return db.transaction(async (tx) => {
    await tx.select().from(families).where(eq(families.id, familyId)).for('update');
    const [member] = await tx.select().from(members).where(currentMember(familyId, memberId));
    if (!member) return 'removed';
    if (member.role === 'guardian') {
      const [guardians] = await tx
        .select({ active: count() })
        .from(members)
        .where(
          and(
            eq(members.familyId, familyId),
            eq(members.role, 'guardian'),
            eq(members.status, 'active'),
          ),
        );
      if (member.status === 'active' && guardians?.active === 1) return 'last_guardian';
    }

    // Before the change, so that someone who is removed hears about it as well.
    await announce(tx, boss, guardian, 'member_removed', member);
    await tx
      .update(members)
      .set({ status: 'removed', passkeyId: null })
      .where(eq(members.id, memberId));
    return 'removed';
  });
}

/**
 * Deletes a family's messages now, and locks everyone out. Their names and addresses stay for one
 * more day, so that they can be told.
 */
export async function deleteFamily(guardian: Member) {
  const { id, familyId } = guardian;
  const { db, boss } = await database();
  await db.transaction(async (tx) => {
    const [deleted] = await tx
      .update(families)
      .set({ deletedAt: new Date() })
      .where(and(eq(families.id, familyId), isNull(families.deletedAt)))
      .returning();
    if (!deleted) return;
    await tx.delete(messages).where(eq(messages.familyId, familyId));

    const auditEventId = await audit(tx, {
      familyId,
      actor: `member:${id}`,
      action: 'family.deleted',
    });
    for (const to of await guardiansAndParents(tx, familyId)) {
      await queueEmail(boss, tx, { auditEventId, template: 'family_deleted', to });
    }
    await tx
      .update(members)
      .set({ status: 'removed', passkeyId: null })
      .where(eq(members.familyId, familyId));
  });
}

/** Sends a new link to someone who hasn't joined, or who has lost the passkey they joined with. */
export async function inviteAgain(guardian: Member, memberId: string) {
  const { db, boss } = await database();
  return db.transaction(async (tx) => {
    const [member] = await tx
      .select()
      .from(members)
      .where(currentMember(guardian.familyId, memberId))
      .for('update');
    if (!member) return 'invited';
    const [recent] = await tx
      .select({ id: invites.id })
      .from(invites)
      .where(and(eq(invites.memberId, memberId), gt(invites.createdAt, minutesAgo(resendMinutes))));
    if (recent) return 'too_soon';
    await invite(boss, tx, guardian, member);
    return 'invited';
  });
}

const currentMember = (familyId: string, memberId: string) =>
  and(eq(members.familyId, familyId), eq(members.id, memberId), ne(members.status, 'removed'));

type Boss = Awaited<ReturnType<typeof database>>['boss'];

async function invite(boss: Boss, tx: Tx, guardian: Member, member: Member) {
  // Only the newest link works.
  await tx
    .update(invites)
    .set({ expiresAt: new Date() })
    .where(and(eq(invites.memberId, member.id), isNull(invites.usedAt)));
  const inviteId = randomUUID();
  await tx.insert(invites).values({
    id: inviteId,
    memberId: member.id,
    invitedBy: guardian.id,
    tokenHash: hashToken(linkToken(inviteId, env().DATA_ENCRYPTION_KEY)),
    expiresAt: minutesAgo(-inviteDays * 24 * 60),
  });
  await audit(tx, {
    familyId: guardian.familyId,
    actor: `member:${guardian.id}`,
    action: 'member.invited',
    details: { member: member.id },
  });
  await queueEmail(boss, tx, { inviteId, template: 'invite', to: member });
}

/** Logs a change to the family and emails everyone who should know about it. */
async function announce(
  tx: Tx,
  boss: Boss,
  by: Member,
  what: 'member_added' | 'member_removed' | 'member_joined',
  member: Member,
) {
  const auditEventId = await audit(tx, {
    familyId: member.familyId,
    actor: `member:${by.id}`,
    action: what.replace('_', '.'),
    details: { member: member.id, role: member.role },
  });
  for (const to of await guardiansAndParents(tx, member.familyId)) {
    if (what === 'member_joined' && to.role === 'parent') continue;
    // Someone who was just added gets an invite instead.
    if (to.id === member.id && what !== 'member_removed') continue;
    await queueEmail(boss, tx, { auditEventId, template: what, to });
  }
}

const guardiansAndParents = (tx: Tx, familyId: string) =>
  tx
    .select()
    .from(members)
    .where(
      and(
        eq(members.familyId, familyId),
        inArray(members.role, ['guardian', 'parent']),
        ne(members.status, 'removed'),
      ),
    );

export async function saveUser(tx: Tx, ssoSub: string, email: string) {
  const [user] = await tx
    .insert(users)
    .values({ ssoSub, email })
    .onConflictDoUpdate({ target: users.ssoSub, set: { email: sql`excluded.email` } })
    .returning({ id: users.id });
  return user?.id;
}

/** The invite behind a link, including one that has been used or has expired. */
export async function findInvite(token: string) {
  const { db } = await database();
  const [found] = await db
    .select({ invite: invites, member: members, family: families })
    .from(invites)
    .innerJoin(members, eq(members.id, invites.memberId))
    .innerJoin(families, eq(families.id, members.familyId))
    .where(and(eq(invites.tokenHash, hashToken(token)), ne(members.status, 'removed')))
    .orderBy(desc(invites.createdAt));
  return found ?? null;
}

const usable = (token: string) =>
  and(
    eq(invites.tokenHash, hashToken(token)),
    isNull(invites.usedAt),
    gt(invites.expiresAt, new Date()),
  );

/** A parent showing that our emails reach them. The link is all we ask for. */
export async function confirmParent(token: string) {
  const { db } = await database();
  const found = await findInvite(token);
  if (found?.member.role !== 'parent') return false;
  return db.transaction(async (tx) => {
    const used = await tx
      .update(invites)
      .set({ usedAt: new Date() })
      .where(usable(token))
      .returning();
    if (used.length === 0) return false;
    await tx.update(members).set({ status: 'active' }).where(eq(members.id, found.member.id));
    await audit(tx, {
      familyId: found.family.id,
      actor: `member:${found.member.id}`,
      action: 'member.confirmed',
    });
    return true;
  });
}

/** Joins with the passkey they just signed in with. From now on it is the only one we accept. */
export async function join(token: string, signIn: SignIn) {
  const { sub, email, passkeyId } = signIn;
  const found = await findInvite(token);
  if (!found || found.member.role === 'parent') return false;
  if (!passkeyId || email !== found.member.email) return false;

  const { db, boss } = await database();
  return db.transaction(async (tx) => {
    const used = await tx
      .update(invites)
      .set({ usedAt: new Date() })
      .where(usable(token))
      .returning();
    if (used.length === 0) return false;
    const [member] = await tx
      .update(members)
      .set({ status: 'active', userId: await saveUser(tx, sub, email), passkeyId })
      .where(and(eq(members.id, found.member.id), ne(members.status, 'removed')))
      .returning();
    if (!member) return tx.rollback();
    await announce(tx, boss, member, 'member_joined', member);
    return true;
  });
}
