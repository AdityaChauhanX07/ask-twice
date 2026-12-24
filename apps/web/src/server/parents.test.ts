import { randomBytes, randomUUID } from 'node:crypto';
import {
  attachments,
  cases,
  families,
  members,
  messages,
  outboundMessages,
  queueEmail,
  unseal,
  unsealBytes,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { database } from './db';
import type { Member } from './families';
import {
  familiesWithParent,
  findMessage,
  findParent,
  latestMessages,
  sendMessage,
} from './parents';

const dataKey = randomBytes(32);
let testDb: Awaited<ReturnType<typeof testDatabase>>;
let sunita: Member;
let aditi: Member;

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

async function family(guardian: string, status: Member['status'] = 'active') {
  const familyId = randomUUID();
  await testDb.db.insert(families).values({
    id: familyId,
    name: 'Sunita',
    agentboxdInboxId: familyId,
    inboxAddress: `${familyId}@example.com`,
  });
  const [parent, by] = await testDb.db
    .insert(members)
    .values([
      { familyId, role: 'parent', name: 'Sunita', email: 'sunita@example.com', status },
      { familyId, role: 'guardian', name: guardian, email: 'x@example.com', status: 'active' },
    ])
    .returning();
  return { familyId, parent: parent!, guardian: by! };
}

beforeEach(async () => {
  await testDb.db.delete(families);
  await testDb.db.execute('delete from pgboss.job');
  ({ parent: sunita, guardian: aditi } = await family('Aditi'));
});

const photo = () =>
  sharp({ create: { width: 40, height: 60, channels: 3, background: 'white' } })
    .withExif({ IFD3: { GPSLatitude: '28/1 36/1 0/1' } })
    .jpeg()
    .toBuffer();

describe('sending us a message', () => {
  test('a screenshot is kept encrypted, without what else was in the file, and gets read', async () => {
    const original = await photo();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    await sendMessage(sunita, '', [original, original]);

    const files = await testDb.db.select().from(attachments).orderBy(attachments.position);
    expect(files.map(({ position }) => position)).toEqual([0, 1]);
    const { id, imageEnc } = files[0]!;
    const kept = await sharp(unsealBytes(imageEnc!, id, dataKey)).metadata();
    expect(kept).toMatchObject({ format: 'webp', width: 40, height: 60 });
    expect(kept.exif).toBeUndefined();

    const [message] = await testDb.db.select().from(messages);
    // Null would mean there was text we couldn't read.
    expect(unseal(message!.rawTextEnc!, message!.id, dataKey)).toBe('');
    const { boss } = await database();
    expect(await boss.fetch('extract')).toMatchObject([{ data: { messageId: message!.id } }]);
  });

  test.each([
    ['a text file', Buffer.from('hello')],
    ['an SVG, which can carry a script', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
  ])('%s is refused, and nothing is stored', async (_, file) => {
    expect(await sendMessage(sunita, 'text', [await photo(), file])).toEqual({
      problem: 'not_a_picture',
    });
    expect(await testDb.db.$count(messages)).toBe(0);
  });

  test('there is a daily limit, which forwarded emails don’t count towards', async () => {
    const { id: senderId, familyId, email: fromEmail } = sunita;
    const row = { familyId, senderId, fromEmail, receivedAt: new Date() };
    const uploads = Array.from({ length: 19 }, () => row);
    await testDb.db.insert(messages).values([...uploads, { ...row, providerMessageId: 'mail-1' }]);

    expect(await sendMessage(sunita, 'one more', [])).toHaveProperty('caseId');
    expect(await sendMessage(sunita, 'too many', [])).toEqual({ problem: 'too_often' });
  });
});

describe('who can send', () => {
  test('only a parent of that family', async () => {
    const other = await family('Kabir');
    await testDb.db
      .update(members)
      .set({ email: 'someone.else@example.com' })
      .where(eq(members.id, other.parent.id));

    expect(await findParent(sunita.familyId, sunita.email)).toMatchObject({ parent: sunita });
    expect(await findParent(other.familyId, sunita.email)).toBeNull();
    // Aditi looks after the family but isn't a parent in it.
    expect(await findParent(sunita.familyId, aditi.email)).toBeNull();
    await testDb.db.update(members).set({ status: 'removed' }).where(eq(members.id, sunita.id));
    expect(await findParent(sunita.familyId, sunita.email)).toBeNull();
  });

  test('a family they never confirmed isn’t offered to them', async () => {
    await family('A stranger', 'invited');
    expect(await familiesWithParent(sunita.email)).toEqual([
      { id: sunita.familyId, guardian: 'Aditi' },
    ]);
  });
});

describe('what a parent sees', () => {
  const tell = async (caseId: string, template: 'unverified' | 'scam') => {
    const { boss } = await database();
    await testDb.db.transaction((tx) => queueEmail(boss, tx, { caseId, template, to: sunita }));
  };
  const send = async () => (await sendMessage(sunita, 'Mummy, paise bhejo', [])).caseId!;

  test('they are told to wait at once, and then whatever we email them', async () => {
    const caseId = await send();
    expect(await testDb.db.$count(outboundMessages)).toBe(0);
    expect(await findMessage(sunita, caseId)).toMatchObject({
      template: 'pause',
      waiting: true,
      reply: { subject: 'Don’t pay yet, we’re checking' },
    });

    await tell(caseId, 'unverified');
    expect(await findMessage(sunita, caseId)).toMatchObject({ template: 'unverified' });

    await testDb.db.update(cases).set({ state: 'denied', closedBy: aditi.id });
    await tell(caseId, 'scam');
    expect(await latestMessages(sunita)).toMatchObject([
      { template: 'scam', waiting: false, reply: { text: expect.stringContaining('Aditi') } },
    ]);
  });

  test('a case settled on the phone no longer says we’re checking', async () => {
    const caseId = await send();
    await testDb.db.update(cases).set({ state: 'closed', closedBy: aditi.id });
    expect(await findMessage(sunita, caseId)).toMatchObject({ spokenTo: 'Aditi', waiting: false });
  });

  test('nobody else in the family can open it', async () => {
    const caseId = await send();
    expect(await findMessage(aditi, caseId)).toBeNull();
    expect(await latestMessages(aditi)).toEqual([]);
  });
});
