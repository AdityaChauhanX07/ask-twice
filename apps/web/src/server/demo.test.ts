import { randomBytes } from 'node:crypto';
import {
  canAnswer,
  cases,
  checks,
  families,
  hashToken,
  linkToken,
  members,
  outboundMessages,
  queueEmail,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { answerCheck } from './checks';
import { database } from './db';
import { latestRun, sendAsSunita } from './demo';
import { familiesOf, findGuardian } from './families';
import type { SignIn } from './sign-in';

const createInbox = vi.hoisted(() => vi.fn());
vi.mock('./inbox', () => ({ createInbox }));

const dataKey = randomBytes(32);
let testDb: Awaited<ReturnType<typeof testDatabase>>;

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

beforeEach(async () => {
  await testDb.db.delete(families);
  createInbox.mockResolvedValue({ id: 'demo', address: 'demo@homingbox.net' });
});

const visitor = (name: string): SignIn => ({
  sub: name,
  email: `${name}@example.com`,
  passkeyId: `${name}-phone`,
  at: new Date(),
});
const priya = visitor('priya');

/** What the worker does once it has read a message that claims to be from Rohan. */
async function askRohan(caseId: string) {
  const { boss } = await database();
  const [found] = await testDb.db.select().from(cases).where(eq(cases.id, caseId));
  const [rohan] = await testDb.db.select().from(members).where(canAnswer(found!.familyId));
  const checkId = crypto.randomUUID();
  const token = linkToken(checkId, dataKey);
  await testDb.db.transaction(async (tx) => {
    await tx
      .update(cases)
      .set({ state: 'checking', claimedMemberId: rohan!.id, requestType: 'money' })
      .where(eq(cases.id, caseId));
    await tx.insert(checks).values({
      id: checkId,
      caseId,
      memberId: rohan!.id,
      sequence: 1,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await queueEmail(boss, tx, { caseId, template: 'check', checkId, to: rohan! });
  });
  return token;
}

test('a visitor sends a scam as Sunita, answers as Rohan and sees what she is told', async () => {
  expect(await latestRun(priya)).toBeNull();
  const { caseId } = (await sendAsSunita(priya, 'hi', 'Mummy 500 bhejo', [])) as { caseId: string };
  expect(await latestRun(priya)).toMatchObject({
    template: 'pause',
    waiting: true,
    email: null,
    message: { text: 'Mummy 500 bhejo' },
  });

  const token = await askRohan(caseId);
  expect((await latestRun(priya))?.email).toEqual({
    subject: 'Did you send this to Sunita?',
    url: `/check/${token}`,
    sentAt: expect.any(Date),
    answered: false,
    mailed: false,
    pageOnly: false,
  });

  await answerCheck(token, priya, 'no');
  expect(await latestRun(priya)).toMatchObject({
    template: 'denied',
    waiting: false,
    email: { answered: true },
    reply: { subject: 'पैसे मत भेजिए। यह Rohan ने नहीं भेजा' },
    inEnglish: { subject: 'Don’t pay. Rohan did not send this' },
  });
});

test('the email about a message nobody can be asked about opens the case', async () => {
  const { boss } = await database();
  const { caseId } = (await sendAsSunita(priya, 'hi', 'Bank se bol raha hun', [])) as {
    caseId: string;
  };
  const [family] = await testDb.db.select().from(families);
  const { guardian } = (await findGuardian(family!.id, priya, { demo: true }))!;
  await testDb.db.transaction((tx) =>
    queueEmail(boss, tx, { caseId, template: 'review', to: guardian }),
  );
  expect((await latestRun(priya))?.email).toMatchObject({
    subject: 'Please call Sunita now',
    url: `/family/${family!.id}/cases/${caseId}`,
  });
});

test('every visitor has one Sunita of their own', async () => {
  await sendAsSunita(priya, 'hi', 'one', []);
  await sendAsSunita(priya, 'hi', 'two', []);
  await sendAsSunita(visitor('kabir'), 'hi', 'three', []);

  expect(await testDb.db.select().from(families)).toHaveLength(2);
  expect((await latestRun(priya))?.message.text).toBe('two');
  expect(await latestRun({ ...priya, passkeyId: 'someone-elses-phone' })).toBeNull();
  expect(await latestRun({ ...priya, passkeyId: null })).toBeNull();
});

test('Sunita is answered in the language of the last message', async () => {
  await sendAsSunita(priya, 'hi', 'Mummy 500 bhejo', []);
  await sendAsSunita(priya, 'en', 'Mom, send $500', []);
  expect((await latestRun(priya))?.reply.subject).toBe('Don’t pay yet, we’re checking');
});

test('a demo family is not one a visitor looks after, so nobody can be added to it', async () => {
  await sendAsSunita(priya, 'hi', 'hello', []);
  const [family] = await testDb.db.select().from(families);
  expect(await familiesOf(priya)).toEqual([]);
  expect(await findGuardian(family!.id, priya)).toBeNull();
  expect(await findGuardian(family!.id, visitor('kabir'), { demo: true })).toBeNull();
});

test('nothing is created when there is no inbox to send from', async () => {
  createInbox.mockResolvedValue(null);
  expect(await sendAsSunita(priya, 'hi', 'hello', [])).toEqual({ problem: 'no_inboxes' });
  expect(await testDb.db.select().from(families)).toHaveLength(0);
  expect(await testDb.db.select().from(outboundMessages)).toHaveLength(0);
});
