import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import {
  audit,
  auditEvents,
  cases,
  checks,
  families,
  findBrokenLink,
  members,
  messages,
} from './index.ts';
import { testDatabase } from './testing.ts';

let database: Awaited<ReturnType<typeof testDatabase>>;
let familyId: string;

beforeAll(async () => {
  database = await testDatabase();
});
afterAll(() => database.drop());

beforeEach(async () => {
  const inbox = crypto.randomUUID();
  const [family] = await database.db
    .insert(families)
    .values({ name: 'Sharma', agentboxdInboxId: inbox, inboxAddress: `${inbox}@homingbox.net` })
    .returning();
  familyId = family!.id;
});

const record = (action: string, details = {}) =>
  database.db.transaction((tx) => audit(tx, { familyId, actor: 'system', action, details }));

const asOwner = async (query: string, values: unknown[]) => {
  const owner = new pg.Client(database.ownerUrl);
  await owner.connect();
  await owner.query(query, values);
  await owner.end();
};

test('an untouched log verifies, including concurrent writes', async () => {
  await record('case.opened', { b: 1, a: 'x', nothing: null });
  await Promise.all(['one', 'two', 'three', 'four'].map((action) => record(action)));

  expect(await findBrokenLink(database.db, familyId)).toBeNull();
});

test('finds an edited event and a deleted one', async () => {
  for (const action of ['one', 'two', 'three', 'four']) await record(action);
  const events = await database.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.familyId, familyId))
    .orderBy(auditEvents.id);

  await asOwner(`update audit_events set details = '{"edited": true}' where id = $1`, [
    events[2]!.id,
  ]);
  expect(await findBrokenLink(database.db, familyId)).toBe(events[2]!.id);

  await asOwner('delete from audit_events where id = $1', [events[1]!.id]);
  expect(await findBrokenLink(database.db, familyId)).toBe(events[2]!.id);
});

test('the app role cannot rewrite the log', async () => {
  await record('one');
  const denied = { cause: { message: 'permission denied for table audit_events' } };

  await expect(database.db.update(auditEvents).set({ action: 'x' })).rejects.toMatchObject(denied);
  await expect(database.db.delete(auditEvents)).rejects.toMatchObject(denied);
});

test('deleting a family removes everything it owns, the log included', async () => {
  const { db } = database;
  const [member] = await db
    .insert(members)
    .values({ familyId, role: 'contact', name: 'Rohan', email: 'rohan@example.com' })
    .returning();
  const [message] = await db
    .insert(messages)
    .values({
      familyId,
      senderId: member!.id,
      providerMessageId: crypto.randomUUID(),
      fromEmail: 'x@example.com',
      receivedAt: new Date(),
    })
    .returning();
  const [opened] = await db
    .insert(cases)
    .values({ familyId, messageId: message!.id, claimedMemberId: member!.id })
    .returning();
  await db.insert(checks).values({
    caseId: opened!.id,
    memberId: member!.id,
    sequence: 1,
    tokenHash: Buffer.from('hash'),
    expiresAt: new Date(),
  });
  await record('case.opened');

  await db.delete(families).where(eq(families.id, familyId));

  expect(await db.$count(auditEvents, eq(auditEvents.familyId, familyId))).toBe(0);
  expect(await db.$count(members, eq(members.familyId, familyId))).toBe(0);
});
