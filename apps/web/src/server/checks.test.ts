import { randomBytes, randomUUID } from 'node:crypto';
import {
  attachments,
  auditEvents,
  cases,
  checks,
  families,
  hashToken,
  linkToken,
  members,
  messages,
  outboundMessages,
  seal,
  users,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { answerCheck, findCheck } from './checks';
import { database } from './db';
import { originalMessage } from './message';

const dataKey = randomBytes(32);
const asRohan = { sub: 'sub-rohan', passkeyId: 'rohan-phone' };
const asPriya = { sub: 'sub-priya', passkeyId: 'priya-phone' };
const minutes = (n: number) => new Date(Date.now() + n * 60_000);
let testDb: Awaited<ReturnType<typeof testDatabase>>;
let token: string;
let rohan: string;
let priya: string;

beforeAll(async () => {
  testDb = await testDatabase();
  vi.stubEnv('DATABASE_URL', testDb.url);
  vi.stubEnv('DATA_ENCRYPTION_KEY', dataKey.toString('base64'));
  vi.stubEnv('AGENTBOXD_API_KEY', 'mr_test');
  vi.stubEnv('AGENTBOXD_WEBHOOK_SECRET', 'whsec_test');
  vi.stubEnv('SSOJET_DOMAIN', 'test.auth.ssojet.com');
  vi.stubEnv('SSOJET_CLIENT_ID', 'cli_test');
  vi.stubEnv('SSOJET_CLIENT_SECRET', 'secret');
});

afterAll(async () => {
  const { boss, close } = await database();
  await boss.stop();
  await close();
  await testDb.drop();
});

/** Sunita has forwarded a message that names Rohan, and he has been sent a check. */
beforeEach(async () => {
  const { db } = testDb;
  await db.delete(families);
  await db.delete(users);
  await db.execute('delete from pgboss.job');

  const familyId = randomUUID();
  const [caseId, messageId, sunita] = [randomUUID(), randomUUID(), randomUUID()];
  [rohan, priya] = [randomUUID(), randomUUID()] as [string, string];
  await db
    .insert(families)
    .values({ id: familyId, name: 'Sharma', agentboxdInboxId: 'i', inboxAddress: 's@example.com' });
  const [rohanUser, priyaUser] = await db
    .insert(users)
    .values([
      { ssoSub: 'sub-rohan', email: 'rohan@example.com' },
      { ssoSub: 'sub-priya', email: 'priya@example.com' },
    ])
    .returning();
  const member = { familyId, status: 'active' } as const;
  const contact = { ...member, role: 'contact' } as const;
  await db.insert(members).values([
    { ...member, id: sunita, role: 'parent', name: 'Sunita', email: 'sunita@example.com' },
    {
      ...contact,
      id: rohan,
      userId: rohanUser!.id,
      passkeyId: 'rohan-phone',
      name: 'Rohan',
      email: 'rohan@example.com',
    },
    {
      ...contact,
      id: priya,
      userId: priyaUser!.id,
      passkeyId: 'priya-phone',
      name: 'Priya',
      email: 'priya@example.com',
    },
  ]);
  await db.insert(messages).values({
    id: messageId,
    familyId,
    providerMessageId: randomUUID(),
    fromEmail: 'sunita@example.com',
    senderId: sunita,
    rawTextEnc: seal('Urgent 20000 bhejo', messageId, dataKey),
    receivedAt: new Date(),
  });
  await db.insert(cases).values({
    id: caseId,
    familyId,
    messageId,
    state: 'checking',
    claimedMemberId: rohan,
    amount: 20_000,
    currency: 'INR',
    destination: 'rohan.k@examplebank',
  });
  token = await sendCheck(caseId, rohan, 1);
});

async function sendCheck(caseId: string, memberId: string, sequence: number) {
  const id = randomUUID();
  const link = linkToken(id, dataKey);
  await testDb.db.insert(checks).values({
    id,
    caseId,
    memberId,
    sequence,
    tokenHash: hashToken(link),
    expiresAt: minutes(20),
  });
  return link;
}

const theCase = async () => (await testDb.db.select().from(cases))[0]!;
const replies = async () =>
  (await testDb.db.select().from(outboundMessages)).map(({ template }) => template);

test.each([
  ['no', 'denied'],
  ['yes', 'confirmed'],
] as const)('"%s" closes the case as %s and tells the parent', async (answer, outcome) => {
  expect(await answerCheck(token, asRohan, answer)).toBe(true);

  expect(await theCase()).toMatchObject({ state: outcome, closedAt: expect.any(Date) });
  expect(await replies()).toEqual([outcome]);
  expect(await testDb.db.select().from(auditEvents)).toMatchObject([
    {
      actor: `member:${rohan}`,
      action: 'check.answered',
      details: {
        answer,
        amount: 20_000,
        currency: 'INR',
        destination: 'rohan.k@examplebank',
        passkey: 'rohan-phone',
      },
    },
  ]);
});

test('"not sure" leaves the case open and has the next contact asked right away', async () => {
  expect(await answerCheck(token, asRohan, 'not_sure')).toBe(true);
  const { id, state } = await theCase();
  expect(state).toBe('checking');
  expect(await replies()).toEqual([]);
  const { boss } = await database();
  expect(await boss.fetch('escalate')).toMatchObject([{ data: { caseId: id, after: 1 } }]);

  // The case is still open, but this link has been used.
  expect(await answerCheck(token, asRohan, 'yes')).toBe(false);
});

test('someone else with the link can neither see the check nor answer it', async () => {
  for (const signIn of [asPriya, { sub: 'sub-stranger', passkeyId: 'strangers-phone' }]) {
    expect(await findCheck(token, signIn)).toBeNull();
    expect(await answerCheck(token, signIn, 'yes')).toBe(false);
  }
  expect(await findCheck('guessed', asRohan)).toBeNull();
  expect(await theCase()).toMatchObject({ state: 'checking' });
});

test.each([
  ['an emailed code', null],
  ['a passkey added after they joined', 'made-by-someone-in-their-mailbox'],
])('Rohan’s own account can’t answer with %s', async (_, passkeyId) => {
  const signIn = { sub: 'sub-rohan', passkeyId };
  expect(await findCheck(token, signIn)).toBeNull();
  expect(await answerCheck(token, signIn, 'yes')).toBe(false);
  expect(await theCase()).toMatchObject({ state: 'checking' });
});

test('a contact who has been removed can’t answer an old link', async () => {
  await testDb.db.update(members).set({ status: 'removed' }).where(eq(members.id, rohan));
  expect(await answerCheck(token, asRohan, 'yes')).toBe(false);
});

test('a link works once', async () => {
  const both = await Promise.all([
    answerCheck(token, asRohan, 'no'),
    answerCheck(token, asRohan, 'yes'),
  ]);
  expect(both.filter(Boolean)).toHaveLength(1);
  expect(await replies()).toHaveLength(1);
});

test('a link stops working when it expires', async () => {
  await testDb.db.update(checks).set({ expiresAt: minutes(-1) });
  expect(await answerCheck(token, asRohan, 'yes')).toBe(false);
  expect(await theCase()).toMatchObject({ state: 'checking' });
});

test('a late answer still reaches the parent', async () => {
  await testDb.db.update(cases).set({ state: 'unverified', closedAt: new Date() });
  expect(await answerCheck(token, asRohan, 'no')).toBe(true);
  expect(await theCase()).toMatchObject({ state: 'denied' });
  expect(await replies()).toEqual(['denied']);
});

test('a sister can’t confirm for her brother, but her no counts', async () => {
  const { id } = await theCase();
  expect(await answerCheck(await sendCheck(id, priya, 2), asPriya, 'yes')).toBe(true);
  expect(await theCase()).toMatchObject({ state: 'checking' });

  expect(await answerCheck(await sendCheck(id, priya, 3), asPriya, 'no')).toBe(true);
  expect(await theCase()).toMatchObject({ state: 'denied' });
});

test('the relative sees the message as it was forwarded', async () => {
  const found = await findCheck(token, asRohan);
  const file = { messageId: found!.message.id, providerAttachmentId: 'a' };
  await testDb.db.insert(attachments).values([
    { ...file, providerAttachmentId: 'b', position: 1, contentType: 'image/png' },
    { ...file, position: 0, contentType: 'image/jpeg' },
    { ...file, providerAttachmentId: 'c', position: 2, contentType: 'image/svg+xml' },
  ]);
  expect(await originalMessage(found!.message)).toEqual({
    text: 'Urgent 20000 bhejo',
    screenshots: [0, 1],
    otherFiles: 1,
    deletedAt: null,
  });
});
