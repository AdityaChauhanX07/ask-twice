import { randomBytes } from 'node:crypto';
import { passkeyUses } from '@ask-twice/db';
import { testDatabase } from '@ask-twice/db/testing';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { database } from './db';
import { passkeyUsed } from './passkey';

const usedAt = Date.parse('2026-12-23T10:48:00.152Z');
const ssojet = vi.fn<typeof fetch>();
let testDb: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  testDb = await testDatabase();
  vi.stubGlobal('fetch', ssojet);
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
  vi.unstubAllGlobals();
  const { boss, close } = await database();
  await boss.stop();
  await close();
  await testDb.drop();
});

beforeEach(async () => {
  await testDb.db.delete(passkeyUses);
  ssojet.mockReset();
  lastUsed({ laptop: '2026-12-20T08:00:00Z', phone: new Date(usedAt).toISOString(), unused: null });
});

function lastUsed(passkeys: Record<string, string | null>) {
  ssojet.mockImplementation(async (url) =>
    Response.json(
      String(url).endsWith('/oauth2/token')
        ? { access_token: 'management-token' }
        : {
            passkeys: Object.entries(passkeys).map(([id, at]) => ({
              id,
              created_at: '2026-12-01T00:00:00Z',
              last_used_at: at,
            })),
          },
    ),
  );
}

/** A session whose token was issued this long after the phone's passkey was used. */
const session = (secondsLater: number, idToken = 'rohan') => ({
  idToken,
  user: { sub: 'sub-rohan', iat: Math.floor(usedAt / 1000 + secondsLater) },
});

test('a sign-in right after a passkey was used is put down to that passkey', async () => {
  expect(await passkeyUsed(session(1))).toBe('phone');

  const [[tokenUrl, tokenRequest], [listUrl, listRequest]] = ssojet.mock.calls as [
    [string, RequestInit],
    [string, RequestInit],
  ];
  expect(tokenUrl).toBe('https://test.auth.ssojet.com/oauth2/token');
  expect(String(tokenRequest.body)).toBe('grant_type=client_credentials&scope=read');
  expect(listUrl).toBe('https://api.ssojet.com/api/v1/users/sub-rohan/passkeys?client_id=cli_test');
  expect(listRequest.headers).toEqual({ authorization: 'Bearer management-token' });
});

test.each([
  ['18 seconds after', 18],
  ['before', -5],
])('a sign-in %s the passkey was used was made with an emailed code', async (_, seconds) => {
  expect(await passkeyUsed(session(seconds))).toBeNull();
});

test('making a passkey counts as using it', async () => {
  const created_at = new Date(usedAt).toISOString();
  ssojet.mockImplementation(async (url) =>
    Response.json(
      String(url).endsWith('/oauth2/token')
        ? { access_token: 'management-token' }
        : { passkeys: [{ id: 'brand-new', created_at }] },
    ),
  );
  expect(await passkeyUsed(session(2))).toBe('brand-new');
});

test('later use of the passkey on another device doesn’t change an earlier session', async () => {
  await passkeyUsed(session(1));
  lastUsed({ phone: new Date(usedAt + 60_000).toISOString() });

  expect(await passkeyUsed(session(1))).toBe('phone');
  expect(ssojet).toHaveBeenCalledTimes(2);
});

test('when two sessions claim the same use, neither is trusted', async () => {
  expect(await passkeyUsed(session(1))).toBe('phone');
  expect(await passkeyUsed(session(3, 'someone in the mailbox'))).toBeNull();
  expect(await passkeyUsed(session(1))).toBeNull();
});

test('one session asking twice at once is not a conflict', async () => {
  expect(await Promise.all([passkeyUsed(session(1)), passkeyUsed(session(1))])).toEqual([
    'phone',
    'phone',
  ]);
});

test('nobody gets in on a guess while SSOJet is down', async () => {
  ssojet.mockResolvedValue(new Response(null, { status: 503 }));
  await expect(passkeyUsed(session(1))).rejects.toThrow('HTTP 503');
  expect(await testDb.db.$count(passkeyUses)).toBe(0);
});
