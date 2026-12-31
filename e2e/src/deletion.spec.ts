import { randomUUID } from 'node:crypto';
import { attachments, cases, messages, seal } from '@ask-twice/db';
import { expect, signIn, test } from './app.ts';

test('a message that turned 7 days old while the server was off is deleted when it’s back', async ({
  app,
  page,
}) => {
  await page.goto('/demo/live');
  await page.getByRole('link', { name: /Start as Rohan/ }).click();
  await signIn(page, 'last-week@example.com', 'a passkey');
  await page
    .getByLabel('Or write one yourself')
    .fill('Hi Mom, it’s Rohan. My phone broke. Can you send $700 to rohan.k@examplebank?');
  await page.getByRole('button', { name: 'Send it', exact: true }).last().click();
  await expect(page.getByRole('link', { name: 'Open it' })).toBeVisible();

  const sent = (await app.db.select().from(cases)).find(({ amount }) => amount === 700);
  if (!sent) throw new Error('the message was not read');
  const { id, familyId, messageId } = sent;
  const picture = { id: randomUUID(), messageId, contentType: 'image/png' };
  const imageEnc = seal('a screenshot', picture.id, app.dataKey);
  await app.db.insert(attachments).values({ ...picture, imageEnc });

  const path = `/family/${familyId}/cases/${id}`;
  const pictureStatus = async () => (await page.request.get(`${path}/screenshot/0`)).status();
  expect(await pictureStatus()).toBe(200);
  await page.goto(path);
  await expect(page.getByText('My phone broke')).toBeVisible();

  await app.restartWorker(() =>
    app.db.update(messages).set({ receivedAt: new Date(Date.now() - 7.1 * 24 * 60 * 60_000) }),
  );

  await expect(async () => {
    await page.reload();
    await expect(page.getByText(/We deleted the message on .+, after 7 days/)).toBeVisible();
  }).toPass();
  await expect(page.getByText('My phone broke')).toHaveCount(0);
  expect(await pictureStatus()).toBe(404);
  await expect(page.getByText('$700').first()).toBeVisible();
  await expect(page.getByText('rohan.k@examplebank').first()).toBeVisible();
  await expect(page.getByText('Sunita forwarded a message.')).toBeVisible();
});
