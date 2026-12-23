import { Agentboxd } from 'agentboxd';
import { expect, test } from 'vitest';
import { agentboxdMail } from './mail.ts';

const pause = {
  inboxId: 'inbox-1',
  messageId: 'message-1',
  to: 'sunita@example.com',
  subject: 'Don’t pay yet',
  text: 'Don’t send money yet.',
  idempotencyKey: 'case-1:pause',
};

/** Agentboxd's HTTP API with one message in it. Records what we post. */
function agentboxd(original: object, { held = false } = {}) {
  const posts: { path: string; key: string | null; body: unknown }[] = [];
  const client = new Agentboxd({
    apiKey: 'mr_test',
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (request.method === 'GET') return Response.json(original);

      posts.push({ path, key: request.headers.get('idempotency-key'), body: await request.json() });
      if (held && path.endsWith('/reply')) {
        return Response.json(
          { error: { code: 'message_withheld', message: 'held' } },
          { status: 409 },
        );
      }
      return Response.json({ id: 'sent-1' }, { status: 202 });
    },
  });
  return { mail: agentboxdMail(client), posts };
}

test('replies in the thread', async () => {
  const { mail, posts } = agentboxd({ from: 'Sunita <sunita@example.com>', reply_to: null });

  expect(await mail.reply(pause)).toBe('sent-1');
  expect(posts).toEqual([
    {
      path: '/v1/inboxes/inbox-1/messages/message-1/reply',
      key: 'case-1:pause',
      body: { text: pause.text },
    },
  ]);
});

test('writes to the parent, not to a Reply-To that points elsewhere', async () => {
  const { mail, posts } = agentboxd({ from: 'sunita@example.com', reply_to: 'x@scam.test' });
  await mail.reply(pause);

  expect(posts).toMatchObject([
    { path: '/v1/inboxes/inbox-1/messages/send', body: { to: 'sunita@example.com' } },
  ]);
});

test('starts a new thread when the forwarded message is held', async () => {
  const { mail, posts } = agentboxd({ from: 'sunita@example.com' }, { held: true });
  await mail.reply(pause);

  expect(posts.map((post) => post.path.split('/').at(-1))).toEqual(['reply', 'send']);
});
