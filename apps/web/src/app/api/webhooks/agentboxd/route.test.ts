import { createHmac, randomBytes } from 'node:crypto';
import { testDatabase } from '@ask-twice/db/testing';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { database } from '@/server/db';
import { POST } from './route';

const secret = 'whsec_test';
let testDb: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  testDb = await testDatabase();
  vi.stubEnv('DATABASE_URL', testDb.url);
  vi.stubEnv('DATA_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
  vi.stubEnv('AGENTBOXD_API_KEY', 'mr_test');
  vi.stubEnv('SSOJET_DOMAIN', 'test.auth.ssojet.com');
  vi.stubEnv('SSOJET_CLIENT_ID', 'cli_test');
  vi.stubEnv('SSOJET_CLIENT_SECRET', 'secret');
  vi.stubEnv('AGENTBOXD_WEBHOOK_SECRET', secret);
});

afterAll(async () => {
  const { boss, close } = await database();
  await boss.stop();
  await close();
  await testDb.drop();
});

afterEach(() => testDb.db.execute('delete from pgboss.job'));

const queued = async () => {
  const { rows } = await testDb.db.execute("select data from pgboss.job where name = 'ingest'");
  return rows.map((row) => row.data);
};

function post(event: object, { signWith = secret, sentAt = Date.now(), tamper = '' } = {}) {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(sentAt / 1000).toString();
  const signature = createHmac('sha256', signWith).update(`${timestamp}.${body}`).digest('hex');
  return POST(
    new Request('http://localhost/api/webhooks/agentboxd', {
      method: 'POST',
      headers: { 'x-mailroom-signature': signature, 'x-mailroom-timestamp': timestamp },
      body: body + tamper,
    }),
  );
}

const received = { type: 'message.received', data: { message_id: 'message-1' } };

test('queues a new message once, however often it is delivered', async () => {
  expect((await post(received)).status).toBe(204);
  expect((await post(received)).status).toBe(204);
  expect(await queued()).toEqual([{ messageId: 'message-1' }]);
});

test('accepts other events without acting on them', async () => {
  expect((await post({ type: 'webhook.test', data: {} })).status).toBe(204);
  expect(await queued()).toEqual([]);
});

test.each([
  ['another secret', { signWith: 'guess' }],
  ['a changed body', { tamper: ' ' }],
  ['a timestamp from six minutes ago', { sentAt: Date.now() - 6 * 60 * 1000 }],
])('rejects %s', async (_, forgery) => {
  expect((await post(received, forgery)).status).toBe(401);
  expect(await queued()).toEqual([]);
});

test('rejects a request with no signature', async () => {
  const request = new Request('http://localhost', { method: 'POST', body: '{}' });
  expect((await POST(request)).status).toBe(401);
});
