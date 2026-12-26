import { randomBytes, randomUUID } from 'node:crypto';
import type { Extraction } from '@ask-twice/core';
import {
  attachments,
  audit,
  auditEvents,
  cases,
  checks,
  extractions,
  families,
  hashToken,
  invites,
  jobQueue,
  linkToken,
  members,
  messages,
  openCase,
  outboundMessages,
  queueEmail,
  seal,
  unseal,
  users,
} from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { eq } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { escalate, timeout } from './checks.ts';
import type { Deps } from './deps.ts';
import { extract } from './extract.ts';
import { ingest } from './ingest.ts';
import type { InboundMessage } from './mail.ts';
import { purge } from './purge.ts';
import { reconcile } from './reconcile.ts';
import { route } from './route.ts';
import { send } from './send.ts';

const dataKey = randomBytes(32);
const scam =
  'Mummy, Rohan bol raha hun. Naya number hai. Urgent 20000 bhejo rohan.k@examplebank pe';

const claim: Extraction = {
  request_type: 'money',
  claimed_identity: { relationship: 'son', name: 'Rohan' },
  amount: 20000,
  currency: 'INR',
  destination: { kind: 'upi', value: 'rohan.k@examplebank' },
  signals: {
    new_number: true,
    urgency: true,
    secrecy: false,
    emotional_pressure: false,
    instructions_to_ai: false,
  },
  language: 'hinglish',
  route: 'trusted_contact',
};

let database: Awaited<ReturnType<typeof testDatabase>>;
let boss: PgBoss;
let deps: Deps;
let family: typeof families.$inferSelect;
let mum: typeof members.$inferSelect;

const mailbox = new Map<string, InboundMessage>();
const reply = vi.fn<Deps['mail']['reply']>(async () => randomUUID());
const sendNew = vi.fn<Deps['mail']['send']>(async () => randomUUID());
const attachment = vi.fn<Deps['mail']['attachment']>(async (id) => Buffer.from(id));
const deleteInbox = vi.fn<Deps['mail']['deleteInbox']>();
const askModel = vi.fn<Deps['model']['extract']>();
const readImage = vi.fn<Deps['readImage']>();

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
      send: sendNew,
      attachment,
      deleteInbox,
    },
    model: { extract: askModel, ping: async () => {} },
    readImage,
    appUrl: 'https://asktwice.example',
  };
});

afterAll(async () => {
  await boss.stop();
  await database.drop();
});

beforeEach(async () => {
  mailbox.clear();
  for (const mock of [reply, sendNew, attachment]) mock.mockClear();
  for (const mock of [askModel, readImage, deleteInbox]) mock.mockReset();
  await database.db.delete(families);
  await database.db.delete(users);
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

const answers = (reply: string) => askModel.mockResolvedValue({ version: 'test-model', reply });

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
  expect(await database.db.select().from(attachments).orderBy(attachments.position)).toMatchObject([
    { providerAttachmentId: 'a1' },
    { providerAttachmentId: 'a2' },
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
  expect(log.map((event) => event.action)).toEqual(['case.opened', 'email.sent']);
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

test('a thank-you for our reply is read without our own words quoted below it', async () => {
  await ingest(deps, { messageId: deliver().id });
  const [job] = await boss.fetch<{ outboundId: string }>('send');
  await send(deps, job!.data);
  const ours = reply.mock.calls[0]![0].text.replaceAll('\n', '\n> ');

  const { id } = deliver({
    text: `Thank you beta\n\nAsk Twice <sharma@homingbox.net>:\n\n> ${ours}`,
  });
  await ingest(deps, { messageId: id });
  const [stored] = await database.db
    .select()
    .from(messages)
    .where(eq(messages.providerMessageId, id));
  expect(unseal(stored!.rawTextEnc!, stored!.id, dataKey)).toBe('Thank you beta');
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

test('a parent who hasn’t confirmed our email yet is still helped', async () => {
  await database.db.update(members).set({ status: 'invited' }).where(eq(members.id, mum.id));
  await ingest(deps, { messageId: deliver().id });

  expect(await database.db.$count(cases)).toBe(1);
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

test('a parent’s mail is checked 20 times a day, and then they are told once', async () => {
  for (let i = 0; i < 23; i++) await ingest(deps, { messageId: deliver().id });

  expect(await database.db.select().from(cases)).toHaveLength(20);
  const queued = await database.db.select().from(outboundMessages);
  expect(queued.filter(({ template }) => template === 'pause')).toHaveLength(20);
  const [told, ...again] = queued.filter(({ template }) => template === 'too_many');
  expect(again).toEqual([]);
  await send(deps, { outboundId: told!.id });
  expect(sendNew.mock.calls[0]![0]).toMatchObject({
    to: mum.email,
    subject: 'अभी किसी को पैसे मत भेजिए। परिवार को फ़ोन कीजिए',
  });
});

describe('family emails', () => {
  const member = (role: 'guardian' | 'contact', name: string) =>
    database.db
      .insert(members)
      .values({ familyId: family.id, role, name, email: `${name.toLowerCase()}@example.com` })
      .returning()
      .then(([added]) => added!);

  async function sendAll() {
    for (const { data } of await boss.fetch<{ outboundId: string }>('send', { batchSize: 10 })) {
      await send(deps, data);
    }
    return sendNew.mock.calls.map(([email]) => email);
  }

  test('an invite carries a link that matches the stored hash', async () => {
    const [aditi, rohan] = [await member('guardian', 'Aditi'), await member('contact', 'Rohan')];
    const inviteId = randomUUID();
    await database.db.transaction(async (tx) => {
      await tx.insert(invites).values({
        id: inviteId,
        memberId: rohan.id,
        invitedBy: aditi.id,
        tokenHash: hashToken(linkToken(inviteId, dataKey)),
        expiresAt: new Date(Date.now() + 60_000),
      });
      for (const to of [rohan, rohan]) {
        await queueEmail(boss, tx, { inviteId, template: 'invite', to });
      }
    });

    const emails = await sendAll();
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      to: 'rohan@example.com',
      subject: 'Aditi wants your help protecting Sunita from scams',
    });
    const token = emails[0]!.text.match(/https:\/\/asktwice\.example\/join\/([\w-]+)/)?.[1];
    expect(await database.db.select().from(invites)).toMatchObject([
      { tokenHash: hashToken(token!) },
    ]);
  });

  test('a change names who made it and whom it affects', async () => {
    const [aditi, rohan] = [await member('guardian', 'Aditi'), await member('contact', 'Rohan')];
    await database.db.transaction(async (tx) => {
      const auditEventId = await audit(tx, {
        familyId: family.id,
        actor: `member:${aditi.id}`,
        action: 'member.added',
        details: { member: rohan.id },
      });
      await queueEmail(boss, tx, { auditEventId, template: 'member_added', to: aditi });
      await queueEmail(boss, tx, { auditEventId, template: 'member_added', to: mum });
    });

    const emails = await sendAll();
    expect(emails.map(({ to }) => to).sort()).toEqual(['aditi@example.com', 'sunita@example.com']);
    expect(emails.find(({ to }) => to === 'aditi@example.com')?.text).toContain(
      'Aditi added Rohan (rohan@example.com) as a trusted contact. If you didn’t expect this, call Aditi now.',
    );
    expect(reply).not.toHaveBeenCalled();
  });

  test('a parent is told when the family is deleted, though they are no longer in it', async () => {
    const aditi = await member('guardian', 'Aditi');
    await database.db.transaction(async (tx) => {
      const actor = `member:${aditi.id}`;
      const auditEventId = await audit(tx, {
        familyId: family.id,
        actor,
        action: 'family.deleted',
      });
      await queueEmail(boss, tx, { auditEventId, template: 'family_deleted', to: mum });
      await tx.update(members).set({ status: 'removed' });
    });

    const [email] = await sendAll();
    expect(email).toMatchObject({
      to: mum.email,
      subject: 'Aditi ने आपके परिवार का Ask Twice बंद कर दिया है',
    });
    expect(email!.text).toContain('sharma@homingbox.net');
  });
});

async function ingestAndTakeJob(overrides: Partial<InboundMessage> = {}) {
  await ingest(deps, { messageId: deliver(overrides).id });
  const [job] = await boss.fetch<{ messageId: string }>('extract');
  return job!.data;
}

describe('reading a message', () => {
  const file = (id: string, content_type: string) => ({ id, content_type });

  test('the model’s answer is stored with its version', async () => {
    answers(JSON.stringify(claim));
    await extract(deps, await ingestAndTakeJob());

    expect(askModel).toHaveBeenCalledExactlyOnceWith(scam);
    expect(await database.db.select().from(extractions)).toMatchObject([
      { modelVersion: 'test-model', output: claim, schemaValid: true },
    ]);
  });

  test.each([
    ['cut off', '{"request_type":"mon', null],
    ['off the schema', '{"request_type":"none"}', { request_type: 'none' }],
  ])('an answer that is %s is kept but marked invalid', async (_, reply, output) => {
    answers(reply);
    await extract(deps, await ingestAndTakeJob());

    expect(await database.db.select().from(extractions)).toMatchObject([
      { output, schemaValid: false },
    ]);
  });

  test('screenshots are read in order, and what we can’t read is left marked as unread', async () => {
    answers(JSON.stringify(claim));
    readImage.mockImplementation(async (image) =>
      image.toString() === 'blurred' ? null : { text: `text of ${image}`, confidence: 93 },
    );
    const attached = [
      file('second', 'image/png'),
      file('invoice', 'application/pdf'),
      file('blurred', 'image/jpeg'),
      file('first', 'image/png'),
    ] as InboundMessage['attachments'];
    await extract(deps, await ingestAndTakeJob({ text: '', attachments: attached }));

    expect(askModel).toHaveBeenCalledExactlyOnceWith('text of second\n\ntext of first');
    const stored = await database.db.select().from(attachments).orderBy(attachments.position);
    expect(stored.map((row) => row.ocrTextEnc !== null)).toEqual([true, false, false, true]);
    expect(stored[0]!.ocrTextEnc!.includes('text of second')).toBe(false);
  });

  test('a retry after the model was down does not read the screenshot again', async () => {
    readImage.mockResolvedValue({ text: scam, confidence: 93 });
    askModel.mockRejectedValueOnce(new Error('model server: HTTP 503'));
    const attached = [file('shot', 'image/png')] as InboundMessage['attachments'];
    const job = await ingestAndTakeJob({ text: '', attachments: attached });

    await expect(extract(deps, job)).rejects.toThrow('503');
    answers(JSON.stringify(claim));
    await extract(deps, job);

    expect(attachment).toHaveBeenCalledExactlyOnceWith('shot');
    expect(askModel).toHaveBeenLastCalledWith(scam);
    expect(await database.db.$count(extractions)).toBe(1);
  });

  test('with nothing to read, the model is not asked', async () => {
    await extract(deps, await ingestAndTakeJob({ text: ' ' }));
    expect(askModel).not.toHaveBeenCalled();
    expect(await boss.fetch('route')).toHaveLength(1);
  });

  test('when it keeps failing, routing goes ahead without it', async () => {
    const messageId = randomUUID();
    await boss.send('extract', { messageId }, { retryLimit: 0 });
    const [job] = await boss.fetch('extract');
    await boss.fail('extract', job!.id);

    expect(await boss.fetch('route')).toMatchObject([{ data: { messageId } }]);
  });
});

describe('acting on a message', () => {
  const nothing: Extraction = {
    ...claim,
    request_type: 'none',
    amount: null,
    destination: { kind: 'none', value: null },
    route: 'none_needed',
  };
  let rohan: typeof members.$inferSelect;

  beforeEach(async () => {
    await database.db.delete(users);
    const [user] = await database.db
      .insert(users)
      .values({ ssoSub: 'sub-rohan', email: 'rohan@example.com' })
      .returning();
    [rohan] = (await database.db
      .insert(members)
      .values({
        familyId: family.id,
        userId: user!.id,
        passkeyId: 'rohan-phone',
        role: 'contact',
        name: 'Rohan',
        relationship: 'son',
        email: 'rohan@example.com',
        status: 'active',
      })
      .returning()) as [typeof rohan];
  });

  /** Runs a message through ingest and extract, up to the point where it can be routed. */
  async function read(extraction: Extraction | null, overrides: Partial<InboundMessage> = {}) {
    const { id } = deliver(overrides);
    await ingest(deps, { messageId: id });
    const [stored] = await database.db.select().from(messages);
    if (extraction) {
      answers(JSON.stringify(extraction));
      await extract(deps, { messageId: stored!.id });
    }
    return { messageId: stored!.id, providerId: id };
  }
  async function sendQueued() {
    for (const { data } of await boss.fetch<{ outboundId: string }>('send', { batchSize: 10 })) {
      await send(deps, data);
    }
  }
  const theCase = async () => (await database.db.select().from(cases))[0];
  const templates = async () =>
    (await database.db.select().from(outboundMessages).orderBy(outboundMessages.createdAt)).map(
      (row) => row.template,
    );

  test('a claim that matches a contact is recorded for them to check', async () => {
    const { messageId } = await read(claim);
    await route(deps, { messageId });

    expect(await theCase()).toMatchObject({
      state: 'checking',
      route: 'trusted_contact',
      claimedMemberId: rohan.id,
      requestType: 'money',
      amount: 20_000,
      currency: 'INR',
      destinationKind: 'upi',
      destination: 'rohan.k@examplebank',
      flags: ['new_number', 'urgency'],
      closedAt: null,
    });
    expect(await templates()).toEqual(['pause', 'check']);
  });

  test('the relative is emailed a link that only they were sent', async () => {
    const { messageId } = await read(claim);
    await route(deps, { messageId });
    await sendQueued();

    expect(sendNew).toHaveBeenCalledOnce();
    const [email] = sendNew.mock.calls[0]!;
    expect(email).toMatchObject({
      to: 'rohan@example.com',
      subject: 'Did you send this to Sunita?',
    });
    expect(email.text).not.toMatch(/20,?000|examplebank/);
    const token = email.text.match(/https:\/\/asktwice\.example\/check\/([\w-]+)/)?.[1];
    const [check] = await database.db.select().from(checks);
    expect(check).toMatchObject({ memberId: rohan.id, sequence: 1, answer: null });
    expect(check!.tokenHash).toEqual(hashToken(token!));
    expect(check!.expiresAt.getTime() - Date.now()).toBeGreaterThan(19 * 60_000);
  });

  test('the parent hears what the relative answered', async () => {
    const { messageId } = await read(claim);
    await route(deps, { messageId });
    const [check] = await database.db.select().from(checks);
    await database.db.update(cases).set({ state: 'denied', closedBy: check!.memberId });
    const [outbound] = await database.db
      .insert(outboundMessages)
      .values({
        caseId: check!.caseId,
        memberId: mum.id,
        template: 'denied',
        locale: 'hi',
        checkId: check!.id,
        idempotencyKey: 'verdict',
      })
      .returning();
    await send(deps, { outboundId: outbound!.id });

    expect(reply.mock.lastCall![0]).toMatchObject({
      to: 'sunita@example.com',
      text: expect.stringContaining('Rohan ने बताया कि यह संदेश उन्होंने नहीं भेजा'),
    });
  });

  test('an address the model made up is not recorded', async () => {
    const destination = { kind: 'upi', value: 'rohan.k@example.com' } as const;
    const { messageId } = await read({ ...claim, destination });
    await route(deps, { messageId });

    expect(await theCase()).toMatchObject({ state: 'checking', destination: null });
  });

  test('a contact without a passkey can’t be asked, so a guardian is', async () => {
    await database.db.update(members).set({ passkeyId: null }).where(eq(members.id, rohan.id));
    const { messageId } = await read(claim);
    await route(deps, { messageId });

    expect(await theCase()).toMatchObject({ state: 'guardian_review', claimedMemberId: null });
  });

  test('the parent is told once when nothing was asked', async () => {
    const { messageId } = await read(nothing, { text: 'Happy Diwali Mummy!' });
    await route(deps, { messageId });
    await route(deps, { messageId });

    expect(await theCase()).toMatchObject({ state: 'closed', closedAt: expect.any(Date) });
    expect(await templates()).toEqual(['pause', 'nothing_asked']);
  });

  test('a photo we can’t read is asked for again', async () => {
    readImage.mockResolvedValue(null);
    const attached = [{ id: 'photo', content_type: 'image/jpeg' }];
    const { messageId } = await read(nothing, {
      text: 'Dekho',
      attachments: attached as InboundMessage['attachments'],
    });
    await route(deps, { messageId });

    expect(await templates()).toEqual(['pause', 'resend']);
  });

  test('without an answer from the model, a guardian decides', async () => {
    const { messageId } = await read(null);
    await route(deps, { messageId });

    expect(await theCase()).toMatchObject({ state: 'guardian_review', requestType: null });
    const events = await database.db.select().from(auditEvents).orderBy(auditEvents.id);
    expect(events.at(-1)).toMatchObject({
      action: 'case.routed',
      details: { route: 'guardian_review', reason: 'not_extracted' },
    });
  });

  test('a warning label that arrived after the message still counts', async () => {
    const { messageId, providerId } = await read(claim);
    mailbox.get(providerId)!.labels = ['ai:injection-risk'];
    await route(deps, { messageId });

    expect(await theCase()).toMatchObject({ state: 'guardian_review' });
    expect(await database.db.select().from(messages)).toMatchObject([
      { labels: ['ai:injection-risk'] },
    ]);
  });

  test('every guardian is asked to call when we can’t check with a relative', async () => {
    const guardian = { familyId: family.id, role: 'guardian', status: 'active' } as const;
    await database.db.insert(members).values([
      { ...guardian, name: 'Aditi', email: 'aditi@example.com' },
      { ...guardian, name: 'Kabir', email: 'kabir@example.com' },
      { ...guardian, name: 'Old', email: 'old@example.com', status: 'removed' },
    ]);
    const { messageId } = await read(null);
    await route(deps, { messageId });
    await sendQueued();

    expect(sendNew.mock.calls.map(([email]) => [email.to, email.subject]).sort()).toEqual([
      ['aditi@example.com', 'Please call Sunita now'],
      ['kabir@example.com', 'Please call Sunita now'],
    ]);
    const { id } = (await theCase())!;
    expect(sendNew.mock.calls[0]![0].text).toContain(
      `https://asktwice.example/family/${family.id}/cases/${id}`,
    );
  });

  test('a picture from our own page is read and answered without an email to go by', async () => {
    const messageId = randomUUID();
    const picture = randomUUID();
    await database.db.transaction(async (tx) => {
      const { id: senderId, email: fromEmail, familyId } = mum;
      const rawTextEnc = seal('', messageId, dataKey);
      await tx.insert(messages).values({
        id: messageId,
        familyId,
        senderId,
        fromEmail,
        rawTextEnc,
        receivedAt: new Date(),
      });
      const imageEnc = seal(Buffer.from('screenshot'), picture, dataKey);
      const files = [{ id: picture, messageId, contentType: 'image/webp', imageEnc }];
      await openCase(boss, tx, { messageId, parent: mum, files });
    });
    readImage.mockImplementation(async (image) =>
      image.toString() === 'screenshot' ? { text: 'Kal milte hain', confidence: 93 } : null,
    );
    answers(JSON.stringify(nothing));
    await extract(deps, { messageId });
    await route(deps, { messageId });
    await sendQueued();

    expect(askModel).toHaveBeenCalledExactlyOnceWith('Kal milte hain');
    expect(await theCase()).toMatchObject({ route: 'none_needed', state: 'closed' });
    expect(attachment).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
    expect(sendNew.mock.calls.map(([email]) => email.to)).toEqual([mum.email]);
  });

  test('the parent hears which guardian recognised a scam', async () => {
    const [aditi] = await database.db
      .insert(members)
      .values({ familyId: family.id, role: 'guardian', name: 'Aditi', email: 'aditi@example.com' })
      .returning();
    const { messageId } = await read(null);
    await route(deps, { messageId });
    const { id: caseId } = (await theCase())!;
    await database.db.update(cases).set({ state: 'denied', closedBy: aditi!.id });
    await database.db.transaction((tx) =>
      queueEmail(boss, tx, { caseId, template: 'scam', to: mum }),
    );
    await sendQueued();

    expect(reply.mock.calls.map(([email]) => email)).toContainEqual(
      expect.objectContaining({ to: mum.email, text: expect.stringContaining('Aditi') }),
    );
  });

  describe('when nobody answers', () => {
    async function addContact(name: string, priority: number, canAnswer = true) {
      const email = `${name.toLowerCase()}@example.com`;
      const [user] = await database.db
        .insert(users)
        .values({ ssoSub: `sub-${name}`, email })
        .returning();
      const [contact] = await database.db
        .insert(members)
        .values({
          familyId: family.id,
          userId: user!.id,
          passkeyId: canAnswer ? 'a-phone' : null,
          role: 'contact',
          name,
          relationship: 'daughter',
          email,
          priority,
          status: 'active',
        })
        .returning();
      return contact!;
    }

    /** Opens a case that is waiting for Rohan, and returns its id. */
    async function askRohan() {
      const { messageId } = await read(claim);
      await route(deps, { messageId });
      return (await theCase())!.id;
    }
    const asked = async () =>
      (await database.db.select().from(checks).orderBy(checks.sequence)).map((row) => row.memberId);
    const answer = (memberId: string, answer: 'no' | 'not_sure') =>
      database.db
        .update(checks)
        .set({ answer, answeredSub: 'sub', answeredAt: new Date() })
        .where(eq(checks.memberId, memberId));

    test('the next contact is due after 10 minutes and the parent’s answer after 20', async () => {
      await askRohan();
      const { rows } = await database.db.execute<{ name: string; minutes: number }>(
        `select name, round(extract(epoch from start_after - now()) / 60)::int as minutes
         from pgboss.job where name in ('escalate', 'timeout') order by name`,
      );
      expect(rows).toEqual([
        { name: 'escalate', minutes: 10 },
        { name: 'timeout', minutes: 20 },
      ]);
    });

    test('contacts are asked in order, skipping anyone without a passkey', async () => {
      const meera = await addContact('Meera', 3);
      await addContact('Kavya', 1, false);
      const priya = await addContact('Priya', 2);
      const caseId = await askRohan();

      await escalate(deps, { caseId, after: 1 });
      expect(await asked()).toEqual([rohan.id, priya.id]);
      // The ten-minute job for a check that has already been followed up.
      await escalate(deps, { caseId, after: 1 });
      expect(await asked()).toEqual([rohan.id, priya.id]);
      await escalate(deps, { caseId, after: 2 });
      expect(await asked()).toEqual([rohan.id, priya.id, meera.id]);
    });

    test('the person a guardian recognised is asked first, whatever their priority', async () => {
      const priya = await addContact('Priya', 9);
      const { messageId } = await read(null);
      await route(deps, { messageId });
      const { id: caseId } = (await theCase())!;
      await database.db.update(cases).set({ state: 'checking', claimedMemberId: priya.id });

      await escalate(deps, { caseId, after: 0 });
      expect(await asked()).toEqual([priya.id]);
      await escalate(deps, { caseId, after: 1 });
      expect(await asked()).toEqual([priya.id, rohan.id]);
      const events = await database.db.select().from(auditEvents);
      expect(events.filter(({ action }) => action === 'case.escalated')).toHaveLength(1);
    });

    test('the second contact is asked about the person named', async () => {
      await addContact('Priya', 2);
      const caseId = await askRohan();
      await escalate(deps, { caseId, after: 1 });
      await sendQueued();

      const subjects = sendNew.mock.calls.map(([email]) => [email.to, email.subject]).sort();
      expect(subjects).toEqual([
        ['priya@example.com', 'Did Rohan send this to Sunita?'],
        ['rohan@example.com', 'Did you send this to Sunita?'],
      ]);
    });

    test('after 20 minutes the parent is told once that it isn’t confirmed', async () => {
      await addContact('Priya', 2);
      const caseId = await askRohan();
      await timeout(deps, { caseId });
      await timeout(deps, { caseId });
      await sendQueued();

      expect(await theCase()).toMatchObject({ state: 'unverified', closedAt: expect.any(Date) });
      expect(await templates()).toEqual(['pause', 'check', 'unverified']);
      expect(reply.mock.calls.map(([email]) => email.text)).toContainEqual(
        expect.stringContaining('हम Rohan से इस संदेश की पुष्टि नहीं कर पाए'),
      );
      await escalate(deps, { caseId, after: 1 });
      expect(await asked()).toEqual([rohan.id]);
    });

    test('the parent isn’t kept waiting once everyone has said they don’t know', async () => {
      const caseId = await askRohan();
      await escalate(deps, { caseId, after: 1 });
      expect(await theCase()).toMatchObject({ state: 'checking' });

      await answer(rohan.id, 'not_sure');
      await escalate(deps, { caseId, after: 1 });
      expect(await theCase()).toMatchObject({ state: 'unverified' });
    });

    test('a case with a guardian stays with them, but the parent still hears back', async () => {
      const { messageId } = await read(null);
      await route(deps, { messageId });
      await timeout(deps, { caseId: (await theCase())!.id });
      await sendQueued();

      expect(await theCase()).toMatchObject({ state: 'guardian_review', closedAt: null });
      expect(await templates()).toEqual(['pause', 'unverified']);
    });

    test('nothing more is sent about a case that is finished', async () => {
      const { messageId } = await read(nothing, { text: 'Happy Diwali Mummy!' });
      await route(deps, { messageId });
      await timeout(deps, { caseId: (await theCase())!.id });

      expect(await templates()).toEqual(['pause', 'nothing_asked']);
    });
  });
});

describe('demo families', () => {
  async function demo(createdAt = new Date()) {
    const [{ id: familyId }] = (await database.db
      .insert(families)
      .values({
        name: 'Sunita',
        agentboxdInboxId: 'demo',
        inboxAddress: 'demo@homingbox.net',
        isSandbox: true,
        createdAt,
      })
      .returning()) as [typeof family];
    const [sunita, visitor] = await database.db
      .insert(members)
      .values([
        { familyId, role: 'parent', name: 'Sunita', email: 'sunita@example.com', status: 'active' },
        { familyId, role: 'guardian', name: 'Rohan', email: 'me@example.com', status: 'active' },
      ])
      .returning();
    const messageId = randomUUID();
    const caseId = await database.db.transaction(async (tx) => {
      await tx.insert(messages).values({
        id: messageId,
        familyId,
        senderId: sunita!.id,
        fromEmail: sunita!.email,
        rawTextEnc: seal(scam, messageId, dataKey),
        receivedAt: createdAt,
      });
      return openCase(boss, tx, { messageId, parent: sunita!, files: [] });
    });
    return { familyId, caseId, sunita: sunita!, visitor: visitor! };
  }

  test('only the visitor gets an email, because their mother is made up', async () => {
    const { caseId, sunita, visitor } = await demo();
    await database.db.transaction(async (tx) => {
      await queueEmail(boss, tx, { caseId, template: 'nothing_asked', to: sunita });
      await queueEmail(boss, tx, { caseId, template: 'review', to: visitor });
    });
    for (const { data } of await boss.fetch<{ outboundId: string }>('send', { batchSize: 5 })) {
      await send(deps, data);
    }

    expect(sendNew).toHaveBeenCalledOnce();
    expect(sendNew.mock.calls[0]![0]).toMatchObject({ inboxId: 'demo', to: 'me@example.com' });
    expect(await database.db.select().from(outboundMessages)).toMatchObject([
      { status: 'sent' },
      { status: 'sent' },
    ]);
  });

  test('only a visitor’s first emails are really sent, because the page shows them all', async () => {
    const { familyId, caseId, visitor } = await demo();
    for (let i = 0; i < 5; i++) {
      const [sent] = await database.db
        .insert(outboundMessages)
        .values({
          caseId,
          memberId: visitor.id,
          template: 'review',
          locale: 'en',
          idempotencyKey: `${familyId}:${i}`,
        })
        .returning();
      await send(deps, { outboundId: sent!.id });
    }
    expect(sendNew).toHaveBeenCalledTimes(3);
    const rows = await database.db.select().from(outboundMessages);
    expect(rows.filter(({ status }) => status === 'sent')).toHaveLength(5);

    const another = await demo();
    await database.db.transaction((tx) =>
      queueEmail(boss, tx, { caseId: another.caseId, template: 'review', to: another.visitor }),
    );
    const [job] = await boss.fetch<{ outboundId: string }>('send');
    await send(deps, job!.data);
    expect(sendNew).toHaveBeenCalledTimes(4);
  });

  test('they can share an inbox, and mail sent to it is ignored', async () => {
    await demo();
    await demo();
    const { id } = deliver({ inbox_id: 'demo', from: 'sunita@example.com' });
    await reconcile(deps);
    expect(await boss.fetch('ingest')).toHaveLength(0);
    await ingest(deps, { messageId: id });
    expect(await database.db.select().from(cases)).toHaveLength(2);
  });

  test('they are deleted after a day, with everything in them', async () => {
    await demo(new Date(Date.now() - 25 * 60 * 60_000));
    const { familyId } = await demo();
    await purge(deps);
    const left = await database.db.select({ id: families.id }).from(families);
    expect(left.map(({ id }) => id).sort()).toEqual([family.id, familyId].sort());
    expect(await database.db.select().from(messages)).toHaveLength(1);
  });
});

describe('after 7 days', () => {
  const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60_000).toISOString();
  const shot = [{ id: 'shot', content_type: 'image/png' }] as InboundMessage['attachments'];

  test('a message’s text and pictures are deleted, and what we read from it stays', async () => {
    readImage.mockResolvedValue({ text: 'rohan.k@examplebank', confidence: 90 });
    answers(JSON.stringify(claim));
    await extract(deps, await ingestAndTakeJob({ received_at: days(7.1), attachments: shot }));
    await purge(deps);

    expect(await database.db.select().from(attachments)).toEqual([]);
    expect(await database.db.select().from(messages)).toMatchObject([
      { rawTextEnc: null, contentDeletedAt: expect.any(Date) },
    ]);
    expect(await database.db.select().from(extractions)).toMatchObject([{ output: claim }]);
    expect(await database.db.select().from(cases)).toHaveLength(1);
    expect(await database.db.select().from(auditEvents)).not.toEqual([]);
  });

  test('and not a day sooner', async () => {
    await ingestAndTakeJob({ received_at: days(6.9), attachments: shot });
    await purge(deps);
    expect(await database.db.select().from(attachments)).toHaveLength(1);
    const [message] = await database.db.select().from(messages);
    expect(message).toMatchObject({ rawTextEnc: expect.any(Buffer), contentDeletedAt: null });
  });
});

describe('a family its guardian deleted', () => {
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60_000);

  async function deleted(at: Date) {
    const [user] = await database.db
      .insert(users)
      .values({ ssoSub: 'sub-aditi', email: 'aditi@example.com' })
      .returning();
    await database.db.insert(members).values({
      familyId: family.id,
      userId: user!.id,
      role: 'guardian',
      name: 'Aditi',
      email: user!.email,
      status: 'removed',
    });
    await database.db.update(families).set({ deletedAt: at });
  }

  test('is gone a day later, with its inbox and the people in it', async () => {
    await deleted(hoursAgo(25));
    await purge(deps);
    expect(deleteInbox).toHaveBeenCalledExactlyOnceWith('inbox-1');
    expect(await database.db.select().from(families)).toEqual([]);
    expect(await database.db.select().from(members)).toEqual([]);
    expect(await database.db.select().from(users)).toEqual([]);
  });

  test('stays until everyone could be told', async () => {
    await deleted(hoursAgo(23));
    await purge(deps);
    expect(deleteInbox).not.toHaveBeenCalled();
    expect(await database.db.select().from(users)).toHaveLength(1);
  });

  test('is tried again if Agentboxd is down', async () => {
    await deleted(hoursAgo(25));
    deleteInbox.mockRejectedValueOnce(new Error('HTTP 503'));
    await purge(deps);
    expect(await database.db.select().from(families)).toHaveLength(1);
    await purge(deps);
    expect(await database.db.select().from(families)).toEqual([]);
  });
});
