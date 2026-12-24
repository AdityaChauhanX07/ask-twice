import { randomBytes } from 'node:crypto';
import {
  auditEvents,
  families,
  invites,
  linkToken,
  members,
  messages,
  outboundMessages,
  users,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { and, desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { database } from './db';
import {
  addMember,
  confirmParent,
  createFamily,
  deleteFamily,
  familiesOf,
  findGuardian,
  inviteAgain,
  isFresh,
  join,
  type Member,
  removeMember,
} from './families';
import type { NewFamily } from './forms';
import { findParent } from './parents';
import type { SignIn } from './sign-in';

let inboxes = 0;
vi.mock('./inbox', () => ({
  createInbox: async () => ({ id: `inbox-${++inboxes}`, address: `f${inboxes}@homingbox.net` }),
}));

const dataKey = randomBytes(32);
const signIn = (name: string, passkeyId: string | null = `${name}-phone`): SignIn => ({
  sub: `sub-${name}`,
  email: `${name}@example.com`,
  passkeyId,
  at: new Date(),
});
const aditi = signIn('aditi');
const rohan = { name: 'Rohan', email: 'rohan@example.com', locale: 'en' } as const;
const rohanAsContact = { ...rohan, role: 'contact', relationship: 'son' } as const;

let testDb: Awaited<ReturnType<typeof testDatabase>>;
let familyId: string;
let guardian: Member;

beforeAll(async () => {
  testDb = await testDatabase();
  for (const [name, value] of Object.entries({
    DATABASE_URL: testDb.url,
    DATA_ENCRYPTION_KEY: dataKey.toString('base64'),
    AGENTBOXD_API_KEY: 'mr_test',
    AGENTBOXD_WEBHOOK_SECRET: 'whsec_test',
    SSOJET_DOMAIN: 'test.auth.ssojet.com',
    SSOJET_CLIENT_ID: 'cli_test',
    SSOJET_CLIENT_SECRET: 'secret',
  })) {
    vi.stubEnv(name, value);
  }
});

afterAll(async () => {
  const { boss, close } = await database();
  await boss.stop();
  await close();
  await testDb.drop();
});

const setUp = (as = aditi, contacts: NewFamily['contacts'] = []) =>
  createFamily(as, {
    guardian: { name: 'Aditi', locale: 'en', relationship: 'daughter' },
    parent: { name: 'Sunita', email: 'sunita@example.com', locale: 'hi' },
    contacts,
  });

beforeEach(async () => {
  await testDb.db.delete(families);
  await testDb.db.delete(users);
  familyId = (await setUp()).familyId!;
  guardian = (await findGuardian(familyId, aditi))!.guardian;
});

const find = async (email: string, role: Member['role']) =>
  (
    await testDb.db
      .select()
      .from(members)
      .where(and(eq(members.email, email), eq(members.role, role)))
  )[0]!;

/** The token in the last invite sent to someone. */
async function linkFor(member: Member) {
  const [invite] = await testDb.db
    .select()
    .from(invites)
    .where(eq(invites.memberId, member.id))
    .orderBy(desc(invites.createdAt))
    .limit(1);
  return linkToken(invite!.id, dataKey);
}

async function addRohan() {
  await addMember(guardian, rohanAsContact);
  const member = await find(rohan.email, 'contact');
  return { member, token: await linkFor(member) };
}

/** Who was sent what, leaving out what `setUp` sent. */
async function emails() {
  const rows = await testDb.db
    .select({ template: outboundMessages.template, to: members.email })
    .from(outboundMessages)
    .innerJoin(members, eq(members.id, outboundMessages.memberId));
  return rows
    .map(({ template, to }) => `${template} → ${to.split('@')[0]}`)
    .filter((email) => email !== 'invite → sunita')
    .sort();
}

test('one form sets up the guardian, who can also be asked, and invites the parent', async () => {
  expect(await find(aditi.email, 'guardian')).toMatchObject({
    status: 'active',
    passkeyId: 'aditi-phone',
  });
  expect(await find(aditi.email, 'contact')).toMatchObject({
    status: 'active',
    passkeyId: 'aditi-phone',
    relationship: 'daughter',
  });
  expect(await find('sunita@example.com', 'parent')).toMatchObject({ status: 'invited' });
  expect(await testDb.db.select().from(outboundMessages)).toMatchObject([{ template: 'invite' }]);
  expect(await familiesOf(aditi)).toMatchObject([{ id: familyId, name: 'Sunita' }]);
});

test('relatives named on the form are invited too, and asked in that order', async () => {
  const priya = { name: 'Priya', email: 'priya@example.com', locale: 'en' } as const;
  const { familyId: id } = await setUp(aditi, [
    { ...rohan, relationship: 'son' },
    { ...priya, relationship: 'daughter' },
    // Her own address, which she already answers from.
    { ...priya, email: aditi.email, relationship: 'daughter' },
  ]);
  const contacts = await testDb.db
    .select({ name: members.name, status: members.status })
    .from(members)
    .where(and(eq(members.familyId, id!), eq(members.role, 'contact')))
    .orderBy(members.priority);
  expect(contacts).toEqual([
    { name: 'Aditi', status: 'active' },
    { name: 'Rohan', status: 'invited' },
    { name: 'Priya', status: 'invited' },
  ]);
  expect(await emails()).toEqual(['invite → priya', 'invite → rohan']);
});

test('one person can look after three families', async () => {
  expect(await setUp()).toEqual({ familyId: expect.any(String) });
  expect(await setUp()).toEqual({ familyId: expect.any(String) });
  expect(await setUp()).toEqual({ problem: 'too_many' });
});

describe('who counts as a guardian', () => {
  test.each([
    ['someone else', signIn('stranger')],
    ['their account opened with an emailed code', signIn('aditi', null)],
    ['their account with a passkey made later', signIn('aditi', 'made-by-someone-else')],
  ])('not %s', async (_, as) => {
    expect(await findGuardian(familyId, as)).toBeNull();
    expect(await familiesOf(as)).toEqual([]);
  });

  test('not a contact who isn’t a guardian too', async () => {
    const { token } = await addRohan();
    await join(token, signIn('rohan'));
    expect(await findGuardian(familyId, signIn('rohan'))).toBeNull();
  });

  test('changes need a sign-in from the last ten minutes', () => {
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    expect(isFresh({ ...aditi, at: minutesAgo(9) })).toBe(true);
    expect(isFresh({ ...aditi, at: minutesAgo(11) })).toBe(false);
  });
});

describe('joining', () => {
  test('ties the passkey to the membership and tells the guardian', async () => {
    const { token } = await addRohan();
    expect(await join(token, signIn('rohan'))).toBe(true);

    expect(await find(rohan.email, 'contact')).toMatchObject({
      status: 'active',
      passkeyId: 'rohan-phone',
    });
    expect(await emails()).toContain('member_joined → aditi');
    expect(await emails()).not.toContain('member_joined → sunita');
  });

  test.each([
    ['another address', signIn('stranger')],
    ['an emailed code', signIn('rohan', null)],
  ])('doesn’t work with %s', async (_, as) => {
    const { token } = await addRohan();
    expect(await join(token, as)).toBe(false);
    // The link hasn't been spent.
    expect(await join(token, signIn('rohan'))).toBe(true);
  });

  test('works once, so a leaked link can’t swap the passkey', async () => {
    const { token } = await addRohan();
    await join(token, signIn('rohan'));
    expect(await join(token, signIn('rohan', 'made-by-someone-else'))).toBe(false);
    expect(await find(rohan.email, 'contact')).toMatchObject({ passkeyId: 'rohan-phone' });
  });

  test('stops working when the link expires or they are removed', async () => {
    const { member, token } = await addRohan();
    await testDb.db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await join(token, signIn('rohan'))).toBe(false);

    await testDb.db.update(invites).set({ expiresAt: new Date(Date.now() + 60_000) });
    await removeMember(guardian, member.id);
    expect(await join(token, signIn('rohan'))).toBe(false);
  });

  test('another family’s invite doesn’t change whom this family trusts', async () => {
    await join((await addRohan()).token, signIn('rohan'));
    const intruder = signIn('mallory');
    const otherFamily = (await setUp(intruder)).familyId!;
    const mallory = (await findGuardian(otherFamily, intruder))!.guardian;
    await addMember(mallory, rohanAsContact);
    const [invited] = await testDb.db
      .select()
      .from(members)
      .where(and(eq(members.familyId, otherFamily), eq(members.email, rohan.email)));

    expect(await join(await linkFor(invited!), signIn('rohan', 'mallorys-passkey'))).toBe(true);
    const ours = and(eq(members.familyId, familyId), eq(members.email, rohan.email));
    expect(await testDb.db.select().from(members).where(ours)).toMatchObject([
      { passkeyId: 'rohan-phone' },
    ]);
  });

  test('a parent only has to show that the email arrived', async () => {
    const token = await linkFor(await find('sunita@example.com', 'parent'));
    expect(await join(token, signIn('sunita'))).toBe(false);
    expect(await confirmParent(token)).toBe(true);
    expect(await confirmParent(token)).toBe(false);
    expect(await find('sunita@example.com', 'parent')).toMatchObject({ status: 'active' });
  });

  test('a contact can’t skip the passkey by using the parent’s button', async () => {
    const { token } = await addRohan();
    expect(await confirmParent(token)).toBe(false);
    expect(await find(rohan.email, 'contact')).toMatchObject({ status: 'invited' });
  });
});

describe('changing the family', () => {
  test('every guardian and parent hears about someone being added or removed', async () => {
    const { member } = await addRohan();
    expect(await emails()).toEqual([
      'invite → rohan',
      'member_added → aditi',
      'member_added → sunita',
    ]);

    await removeMember(guardian, member.id);
    expect(await emails()).toEqual(
      expect.arrayContaining(['member_removed → aditi', 'member_removed → sunita']),
    );
    expect(await find(rohan.email, 'contact')).toMatchObject({
      status: 'removed',
      passkeyId: null,
    });
    const log = await testDb.db.select().from(auditEvents).orderBy(auditEvents.id);
    expect(log.map(({ action }) => action)).toEqual([
      'family.created',
      'member.invited',
      'member.added',
      'member.invited',
      'member.removed',
    ]);
  });

  test('a guardian who is removed hears about it, and the last one can’t be', async () => {
    expect(await removeMember(guardian, guardian.id)).toBe('last_guardian');

    await addMember(guardian, { ...rohan, role: 'guardian', relationship: null });
    expect(await removeMember(guardian, guardian.id)).toBe('last_guardian');
    await join(await linkFor(await find(rohan.email, 'guardian')), signIn('rohan'));
    const { guardian: second } = (await findGuardian(familyId, signIn('rohan')))!;
    expect(await removeMember(second, guardian.id)).toBe('removed');
    expect(await emails()).toContain('member_removed → aditi');
    expect(await findGuardian(familyId, aditi)).toBeNull();
    expect(await find(aditi.email, 'guardian')).toMatchObject({ passkeyId: null });
  });

  test('a guardian can’t touch another family', async () => {
    const { member } = await addRohan();
    const intruder = signIn('mallory');
    const mallory = (await findGuardian((await setUp(intruder)).familyId!, intruder))!.guardian;
    await removeMember(mallory, member.id);
    await inviteAgain(mallory, member.id);

    expect(await find(rohan.email, 'contact')).toMatchObject({ status: 'invited' });
    expect(await testDb.db.$count(invites, eq(invites.memberId, member.id))).toBe(1);
  });

  test('nobody is listed twice, and there is a limit', async () => {
    await addRohan();
    expect(await addMember(guardian, rohanAsContact)).toBe('already_added');
    for (let n = 1; n <= 8; n++) {
      await addMember(guardian, { ...rohanAsContact, email: `cousin${n}@example.com` });
    }
    expect(await addMember(guardian, { ...rohanAsContact, email: 'x@example.com' })).toBe('full');
  });

  test('a new link replaces the old one, a few minutes apart', async () => {
    const { member, token } = await addRohan();
    expect(await inviteAgain(guardian, member.id)).toBe('too_soon');

    await testDb.db.update(invites).set({ createdAt: new Date(Date.now() - 6 * 60_000) });
    expect(await inviteAgain(guardian, member.id)).toBe('invited');
    expect(await join(token, signIn('rohan'))).toBe(false);
    expect(await join(await linkFor(member), signIn('rohan'))).toBe(true);
  });
});

describe('deleting a family', () => {
  test('takes its messages with it and locks everyone out', async () => {
    const { token } = await addRohan();
    await join(token, signIn('rohan'));
    const sunita = await find('sunita@example.com', 'parent');
    await testDb.db.insert(messages).values({
      familyId,
      senderId: sunita.id,
      fromEmail: sunita.email,
      receivedAt: new Date(),
    });
    await deleteFamily(guardian);

    expect(await testDb.db.select().from(messages)).toEqual([]);
    expect(await findGuardian(familyId, aditi)).toBeNull();
    expect(await familiesOf(aditi)).toEqual([]);
    expect(await findParent(familyId, sunita.email)).toBeNull();
    const everyone = await testDb.db.select().from(members);
    expect(everyone.every((member) => member.status === 'removed' && !member.passkeyId)).toBe(true);
  });

  test('tells the guardians and parents, once', async () => {
    await deleteFamily(guardian);
    await deleteFamily(guardian);
    expect(await emails()).toEqual(['family_deleted → aditi', 'family_deleted → sunita']);
  });

  test('doesn’t make room for another one the same day', async () => {
    const { familyId: second } = await setUp();
    await setUp();
    await deleteFamily((await findGuardian(second!, aditi))!.guardian);
    expect(await setUp()).toEqual({ problem: 'too_many' });
  });
});
