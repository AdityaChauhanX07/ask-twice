import { randomUUID } from 'node:crypto';
import { families, members } from '@ask-twice/db';
import { expect, test } from './app.ts';

const parents = 6;
const messagesEach = 10;

test('many emails at once are each answered, once', async ({ app }) => {
  const mail: { from: string; to: string }[] = [];
  for (let i = 0; i < parents; i++) {
    const { address, id: inboxId } = await app.createInbox(`burst-${i}`);
    const familyId = randomUUID();
    const family = { id: familyId, name: `Parent ${i}`, agentboxdInboxId: inboxId };
    await app.db.insert(families).values({ ...family, inboxAddress: address });
    const from = `parent-${i}@example.com`;
    const person = { familyId, status: 'active', locale: 'en' } as const;
    const rohan = { name: 'Rohan', relationship: 'son', passkeyId: `phone-${i}` } as const;
    await app.db.insert(members).values([
      { ...person, role: 'parent', name: 'Sunita', email: from },
      { ...person, ...rohan, role: 'contact', email: `son-${i}@example.com` },
    ]);
    for (let n = 0; n < messagesEach; n++) mail.push({ from, to: address });
  }

  const started = Date.now();
  const ids = mail.map(({ from, to }, n) =>
    app.receive(from, to, `Hi Mom, it’s Rohan. Can you send $${n + 1} to rohan.k@examplebank?`),
  );
  // Agentboxd delivers at least once, so every webhook comes three times.
  const statuses = await Promise.all([...ids, ...ids, ...ids].map((id) => app.deliverWebhook(id)));
  expect(statuses.filter((status) => status !== 204)).toEqual([]);

  const told = () =>
    app
      .emails()
      .filter(({ to, text }) => to.startsWith('parent-') && text.includes('any code yet'));
  await expect.poll(() => told().length, { timeout: 45_000 }).toBe(ids.length);
  const toldAfter = (Date.now() - started) / 1000;
  const checks = () => app.emails().filter(({ to }) => to.startsWith('son-'));
  await expect.poll(() => checks().length, { timeout: 45_000 }).toBe(ids.length);
  console.log(`${ids.length} parents told to wait within ${toldAfter.toFixed(1)} s`);

  expect(new Set(told().map(({ inReplyTo }) => inReplyTo))).toEqual(new Set(ids));
  expect(new Set(checks().map(({ text }) => /check\/\S+/.exec(text)?.[0])).size).toBe(ids.length);
  // The model is slow, so it mustn't be asked about the same message twice.
  expect(app.asked.filter((prompt) => prompt.includes('rohan.k@examplebank?'))).toHaveLength(
    ids.length,
  );
});
