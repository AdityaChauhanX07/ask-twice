import { afterEach, expect, test, vi } from 'vitest';
import { createInbox } from './inbox';

vi.mock('./env', () => ({ env: () => ({ AGENTBOXD_API_KEY: 'mr_test' }) }));
const agentboxd = vi.fn<typeof fetch>();
vi.stubGlobal('fetch', agentboxd);
afterEach(() => agentboxd.mockReset());

const refuse = (code: string, status: number) =>
  agentboxd.mockImplementation(async () =>
    Response.json({ error: { code, message: code } }, { status }),
  );
const usernames = () =>
  agentboxd.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).username as string);

test.each([
  ['Sunita Sharma', /^sunita-sharma-\d{3}$/],
  ['सुनीता', /^family-\d{3}$/],
])('%s gets an address that is easy to read out', async (name, address) => {
  agentboxd.mockResolvedValue(Response.json({ id: 'inbox' }, { status: 201 }));
  await createInbox('family-1', name);
  expect(usernames()).toEqual([expect.stringMatching(address)]);
});

test('another number is tried when an address is taken, but not forever', async () => {
  refuse('address_taken', 409);
  await expect(createInbox('family-1', 'Sunita')).rejects.toMatchObject({ code: 'address_taken' });
  expect(usernames()).toHaveLength(5);
});

test('a plan with no inboxes left is not an error', async () => {
  refuse('plan_limit_inboxes', 403);
  expect(await createInbox('family-1', 'Sunita')).toBeNull();
});
