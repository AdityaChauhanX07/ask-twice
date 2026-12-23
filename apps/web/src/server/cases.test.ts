import { randomBytes, randomUUID } from 'node:crypto';
import {
  audit,
  cases,
  families,
  findBrokenLink,
  members,
  messages,
  outboundMessages,
  users,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  askContact,
  callScam,
  closeCase,
  contactsToAsk,
  findCase,
  historyOf,
  latestCases,
  unknownSenders,
} from './cases';
import { database } from './db';
import type { Member } from './families';
import { statusOf } from './timeline';

let testDb: Awaited<ReturnType<typeof testDatabase>>;
let ours: Awaited<ReturnType<typeof family>>;
let caseId: string;

beforeAll(async () => {
  testDb = await testDatabase();
  for (const [name, value] of Object.entries({
    DATABASE_URL: testDb.url,
    DATA_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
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

/** Sunita, her guardian Aditi, and Rohan, who can be asked. */
async function family() {
  const familyId = randomUUID();
  await testDb.db.insert(families).values({
    id: familyId,
    name: 'Sunita',
    agentboxdInboxId: familyId,
    inboxAddress: `${familyId}@example.com`,
  });
  const add = async (role: Member['role'], name: string, passkeyId: string | null = null) => {
    const [added] = await testDb.db
      .insert(members)
      .values({
        familyId,
        role,
        name,
        passkeyId,
        email: `${name.toLowerCase()}@example.com`,
        status: 'active',
      })
      .returning();
    return added!;
  };
  return {
    familyId,
    sunita: await add('parent', 'Sunita'),
    aditi: await add('guardian', 'Aditi', 'aditi-phone'),
    rohan: await add('contact', 'Rohan', 'rohan-phone'),
    add,
  };
}

async function openCase({ familyId, sunita }: typeof ours, state: 'guardian_review' | 'checking') {
  const [message] = await testDb.db
    .insert(messages)
    .values({
      familyId,
      providerMessageId: randomUUID(),
      fromEmail: sunita.email,
      senderId: sunita.id,
      receivedAt: new Date(),
    })
    .returning();
  const [opened] = await testDb.db
    .insert(cases)
    .values({ familyId, messageId: message!.id, state })
    .returning();
  await testDb.db.transaction(async (tx) => {
    const event = { familyId, caseId: opened!.id };
    await audit(tx, { ...event, actor: `member:${sunita.id}`, action: 'case.opened' });
    if (state === 'guardian_review') {
      const details = { route: state, reason: 'no_match' };
      await audit(tx, { ...event, actor: 'system', action: 'case.routed', details });
    }
  });
  return opened!.id;
}

beforeEach(async () => {
  await testDb.db.delete(families);
  await testDb.db.delete(users);
  await testDb.db.execute('delete from pgboss.job');
  ours = await family();
  caseId = await openCase(ours, 'guardian_review');
});

const theCase = async (id = caseId) =>
  (await testDb.db.select().from(cases).where(eq(cases.id, id)))[0]!;
const emails = async () =>
  (await testDb.db.select().from(outboundMessages)).map(({ template, memberId }) => ({
    template,
    memberId,
  }));
const history = async () => {
  const { entries } = await historyOf((await findCase(ours.familyId, caseId))!);
  return entries.map(({ text }) => text);
};

describe('another family', () => {
  test('can’t see our cases', async () => {
    const theirs = await family();
    expect(await latestCases(theirs.familyId)).toEqual([]);
    expect(await findCase(theirs.familyId, caseId)).toBeNull();
    expect(await findCase(ours.familyId, caseId)).not.toBeNull();
    expect(await findCase(ours.familyId, 'not-an-id')).toBeNull();
  });

  test('can’t decide them either', async () => {
    const { aditi: stranger, rohan: theirRohan } = await family();
    await callScam(stranger, caseId);
    await closeCase(stranger, caseId);
    await askContact(stranger, caseId, theirRohan.id);

    expect(await theCase()).toMatchObject({ state: 'guardian_review', claimedMemberId: null });
    expect(await emails()).toEqual([]);
  });

  test('can’t have its people asked about our case', async () => {
    const { rohan: theirRohan } = await family();
    await askContact(ours.aditi, caseId, theirRohan.id);
    expect(await theCase()).toMatchObject({ state: 'guardian_review' });
  });
});

describe('a guardian', () => {
  test('can call it a scam, and the parent hears it once', async () => {
    await callScam(ours.aditi, caseId);
    await callScam(ours.aditi, caseId);

    expect(await theCase()).toMatchObject({ state: 'denied', closedBy: ours.aditi.id });
    expect(await emails()).toEqual([{ template: 'scam', memberId: ours.sunita.id }]);
    expect(statusOf((await findCase(ours.familyId, caseId))!)).toBe('Aditi called it a scam');
    expect(await history()).toEqual([
      'Sunita forwarded a message.',
      'We read it and need a guardian. It doesn’t match anyone we can ask.',
      'Aditi called it a scam.',
    ]);
  });

  test('can stop a check that is still waiting, but not undo an answer', async () => {
    const waiting = await openCase(ours, 'checking');
    await callScam(ours.aditi, waiting);
    expect(await theCase(waiting)).toMatchObject({ state: 'denied' });

    const answered = await openCase(ours, 'checking');
    await testDb.db.update(cases).set({ state: 'confirmed' }).where(eq(cases.id, answered));
    await callScam(ours.aditi, answered);
    expect(await theCase(answered)).toMatchObject({ state: 'confirmed' });
  });

  test('can name the person to ask, and the parent’s answer gets a new deadline', async () => {
    await askContact(ours.aditi, caseId, ours.rohan.id);

    expect(await theCase()).toMatchObject({ state: 'checking', claimedMemberId: ours.rohan.id });
    const { rows } = await testDb.db.execute<{ name: string; after: string; minutes: number }>(
      `select name, data->>'after' as after,
         round(extract(epoch from start_after - now()) / 60)::int as minutes
       from pgboss.job order by name`,
    );
    expect(rows).toEqual([
      { name: 'escalate', after: '0', minutes: 0 },
      { name: 'timeout', after: null, minutes: 20 },
    ]);
    expect((await history()).at(-1)).toBe('Aditi said to check with Rohan.');
  });

  test('can only ask someone who could answer', async () => {
    const priya = await ours.add('contact', 'Priya');
    expect(await contactsToAsk(ours.familyId)).toEqual([{ id: ours.rohan.id, name: 'Rohan' }]);
    await askContact(ours.aditi, caseId, priya.id);
    await askContact(ours.aditi, caseId, ours.sunita.id);
    expect(await theCase()).toMatchObject({ state: 'guardian_review' });
  });

  test('can close it without another email', async () => {
    await closeCase(ours.aditi, caseId);
    expect(await theCase()).toMatchObject({ state: 'closed', closedBy: ours.aditi.id });
    expect(await emails()).toEqual([]);

    // While a relative is being asked, only their answer or a warning can end it.
    const waiting = await openCase(ours, 'checking');
    await closeCase(ours.aditi, waiting);
    expect(await theCase(waiting)).toMatchObject({ state: 'checking' });
  });
});

test('the history says when the log has been tampered with', async () => {
  const found = (await findCase(ours.familyId, caseId))!;
  expect((await historyOf(found)).intact).toBe(true);

  await testDb.asOwner(`update audit_events set details = '{"reason": "not_family"}'
    where action = 'case.routed'`);
  expect(await findBrokenLink(testDb.db, ours.familyId)).not.toBeNull();
  expect((await historyOf(found)).intact).toBe(false);
});

test('strangers’ mail is grouped by address, newest first', async () => {
  const from = (fromEmail: string, daysAgo: number, familyId = ours.familyId) =>
    testDb.db.insert(messages).values({
      familyId,
      fromEmail,
      providerMessageId: randomUUID(),
      receivedAt: new Date(Date.now() - daysAgo * 86_400_000),
    });
  await from('mum.other@example.com', 3);
  await from('mum.other@example.com', 1);
  await from('spam@example.net', 2);
  await from('elsewhere@example.com', 0, (await family()).familyId);

  expect(await unknownSenders(ours.familyId)).toEqual([
    { email: 'mum.other@example.com', times: 2, last: expect.any(Date) },
    { email: 'spam@example.net', times: 1, last: expect.any(Date) },
  ]);
});
