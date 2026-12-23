import { randomBytes, randomUUID } from 'node:crypto';
import {
  attachments,
  auditEvents,
  cases,
  families,
  jobQueue,
  members,
  messages,
  outboundMessages,
  unseal,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { eq } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Deps } from './deps.ts';
import { ingest } from './ingest.ts';
import type { InboundMessage } from './mail.ts';
import { reconcile } from './reconcile.ts';
import { send } from './send.ts';

const dataKey = randomBytes(32);
const scam =
  'Mummy, Rohan bol raha hun. Naya number hai. Urgent 20000 bhejo rohan.k@examplebank pe';

let database: Awaited<ReturnType<typeof testDatabase>>;
let boss: PgBoss;
let deps: Deps;
let family: typeof families.$inferSelect;
let mum: typeof members.$inferSelect;

const mailbox = new Map<string, InboundMessage>();
const reply = vi.fn<Deps['mail']['reply']>(async () => randomUUID());

beforeAll(async () => {
  database = await testDatabase();
  boss = jobQueue(database.url, { supervise: false, schedule: false });
  await boss.start();
  deps = {
    db: database.db,
    boss,
    dataKey,
    log: pino({ level: 'silent' }),
    mail: {
      read: async (id) => mailbox.get(id)!,
      inbound: async () => ({ data: [...mailbox.values()], next_cursor: null }),
      reply,
    },
  };
});

afterAll(async () => {
  await boss.stop();
  await database.drop();
});

beforeEach(async () => {
  mailbox.clear();
  reply.mockClear();
  await database.db.delete(families);
  await database.db.execute('delete from pgboss.job');

  [family] = (await database.db
    .insert(families)
    .values({ name: 'Sharma', agentboxdInboxId: 'inbox-1', inboxAddress: 'sharma@homingbox.net' })
    .returning()) as [typeof family];
  [mum] = (await database.db
    .insert(members)
    .values({
      familyId: family.id,
      role: 'parent',
      name: 'Sunita',
      email: 'sunita@example.com',
      locale: 'hi',
      status: 'active',
    })
    .returning()) as [typeof mum];
});

function deliver(overrides: Partial<InboundMessage> = {}) {
  const now = new Date().toISOString();
  const message: InboundMessage = {
    id: randomUUID(),
    inbox_id: 'inbox-1',
    thread_id: 'thread-1',
    from: 'Sunita Sharma <Sunita@example.com>',
    text: scam,
    extracted_text: '',
    labels: [],
    attachments: [],
    created_at: now,
    received_at: now,
    ...overrides,
  };
  mailbox.set(message.id, message);
  return message;
}

test('a parent’s forward opens a case and is answered with the pause reply', async () => {
  const { id } = deliver({
    attachments: [
      { id: 'a1', content_type: 'image/png' },
      { id: 'a2', content_type: 'application/pdf' },
    ] as InboundMessage['attachments'],
  });
  await ingest(deps, { messageId: id });

  const [stored] = await database.db.select().from(messages);
  expect(stored).toMatchObject({ senderId: mum.id, withheld: false });
  expect(unseal(stored!.rawTextEnc!, stored!.id, dataKey)).toBe(scam);
  expect(await database.db.select().from(attachments)).toMatchObject([
    { providerAttachmentId: 'a1' },
  ]);

  const [job] = await boss.fetch<{ outboundId: string }>('send');
  await send(deps, job!.data);
  await send(deps, job!.data);

  expect(reply).toHaveBeenCalledOnce();
  expect(reply.mock.calls[0]![0]).toMatchObject({
    inboxId: 'inbox-1',
    messageId: id,
    to: 'sunita@example.com',
    text: expect.stringMatching(/^नमस्ते Sunita जी,\n\nअभी पैसे मत भेजिए/),
  });
  expect(await database.db.select().from(outboundMessages)).toMatchObject([{ status: 'sent' }]);

  const log = await database.db.select().from(auditEvents).orderBy(auditEvents.id);
  expect(log.map((event) => event.action)).toEqual(['case.opened', 'reply.sent']);
});

test('a parent still gets the pause reply when Agentboxd withholds the message', async () => {
  const { id } = deliver({ withheld: { state: 'held', reason: 'phishing', attachments: 1 } });
  // The API leaves these out of withheld mail.
  const { text, extracted_text, attachments, ...metadata } = mailbox.get(id)!;
  mailbox.set(id, metadata as InboundMessage);
  await ingest(deps, { messageId: id });

  expect(await database.db.select().from(messages)).toMatchObject([
    { withheld: true, rawTextEnc: null },
  ]);
  expect(await boss.fetch('send')).toHaveLength(1);
});

test('the same message delivered three times opens one case', async () => {
  const { id } = deliver();
  await Promise.all([1, 2, 3].map(() => ingest(deps, { messageId: id })));

  expect(await database.db.$count(cases)).toBe(1);
  expect(await database.db.$count(outboundMessages)).toBe(1);
});

test('a stranger gets no case and no reply, and their text is not kept', async () => {
  const { id } = deliver({ from: '"sunita@example.com" <someone@scam.test>' });
  await ingest(deps, { messageId: id });

  expect(await database.db.$count(cases)).toBe(0);
  expect(await boss.fetch('send')).toHaveLength(0);
  expect(await database.db.select().from(messages)).toMatchObject([
    { senderId: null, rawTextEnc: null },
  ]);
  expect(await database.db.select().from(auditEvents)).toMatchObject([
    { action: 'message.unknown_sender', details: { from: 'someone@scam.test' } },
  ]);
});

test('a parent who was removed counts as a stranger', async () => {
  await database.db.update(members).set({ status: 'removed' }).where(eq(members.id, mum.id));
  await ingest(deps, { messageId: deliver().id });

  expect(await database.db.$count(cases)).toBe(0);
});

test('an automatic reply from a parent does not open a case', async () => {
  await ingest(deps, { messageId: deliver({ auto_reply: true }).id });

  expect(await database.db.$count(cases)).toBe(0);
  expect(await database.db.$count(messages)).toBe(1);
});

test('reconcile queues only recent mail we have not stored, once', async () => {
  const seen = deliver();
  await ingest(deps, { messageId: seen.id });
  const missed = deliver();
  deliver({ inbox_id: 'someone-elses-inbox' });
  deliver({ created_at: '2020-01-01T00:00:00.000Z' });

  await reconcile(deps);
  await reconcile(deps);

  const jobs = await boss.fetch('ingest', { batchSize: 10 });
  expect(jobs.map((job) => job.data)).toEqual([{ messageId: missed.id }]);
});
