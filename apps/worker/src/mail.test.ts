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

/** Agentboxd's HTTP API with one message in it, or none. Records what we post. */
function agentboxd(original: object | null) {
  const posts: { path: string; key: string | null; body: unknown }[] = [];
  const client = new Agentboxd({
    apiKey: 'mr_test',
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (request.method === 'GET') {
        return original
          ? Response.json(original)
          : Response.json({ error: { code: 'not_found', message: 'gone' } }, { status: 404 });
      }

      posts.push({ path, key: request.headers.get('idempotency-key'), body: await request.json() });
      return Response.json({ id: 'sent-1' }, { status: 202 });
    },
  });
  return { mail: agentboxdMail(client, 'mr_test'), posts };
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

test('starts a new thread when the forwarded message is withheld', async () => {
  const { mail, posts } = agentboxd({
    from: 'sunita@example.com',
    withheld: { state: 'held', reason: 'phishing', attachments: 0 },
  });
  await mail.reply(pause);

  expect(posts.map((post) => post.path.split('/').at(-1))).toEqual(['send']);
});

test('starts a new thread when the forwarded message has been deleted', async () => {
  const { mail, posts } = agentboxd(null);
  await mail.reply(pause);

  expect(posts).toMatchObject([
    { path: '/v1/inboxes/inbox-1/messages/send', body: { subject: pause.subject } },
  ]);
});
