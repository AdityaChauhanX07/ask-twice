import { randomBytes } from 'node:crypto';
import type { Jobs } from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { database } from '@/server/db';
import { GET } from './route';

let testDb: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  testDb = await testDatabase();
  vi.stubEnv('DATABASE_URL', testDb.url);
  vi.stubEnv('DATA_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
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

beforeEach(async () => {
  await testDb.db.execute('delete from pgboss.job');
});

async function run(queue: keyof Jobs, outcome: 'complete' | 'fail') {
  const { boss } = await database();
  await boss.send(queue, {});
  for (const { id } of await boss.fetch(queue)) await boss[outcome](queue, id);
}

async function status() {
  const response = await GET();
  return [response.status, await response.json()];
}

test('everything is fine while the worker’s jobs succeed', async () => {
  await run('heartbeat', 'complete');
  await run('reconcile', 'complete');
  expect(await status()).toEqual([200, { database: 'ok', model: 'ok', email: 'ok' }]);
});

test('one part failing is enough', async () => {
  await run('heartbeat', 'fail');
  await run('reconcile', 'complete');
  expect(await status()).toEqual([503, { database: 'ok', model: 'down', email: 'ok' }]);
});

test('a worker that stopped is noticed', async () => {
  await run('heartbeat', 'complete');
  await run('reconcile', 'complete');
  await testDb.db.execute("update pgboss.job set completed_on = now() - interval '6 minutes'");
  expect(await status()).toEqual([503, { database: 'ok', model: 'down', email: 'down' }]);
});
