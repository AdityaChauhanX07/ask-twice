import { expect, linkIn, signIn, test } from './app.ts';

const sunita = 'sunita.sharma@example.com';
const rohan = 'rohan@example.com';
/** What somebody on a slow phone has when they press a button early. */
const beforeScripts = { javaScriptEnabled: false };

test('a family sets up, and only the real Rohan can answer for Rohan', async ({
  app,
  browser,
  page,
}) => {
  let inbox = '';

  await test.step('Rohan puts the family on the board', async () => {
    await page.goto('/family/new');
    await page.getByLabel('Your parent').fill('Sunita');
    await page.getByLabel('The email address they’ll forward from').fill(sunita);
    await page.getByLabel('You', { exact: true }).fill('Rohan');
    await page.getByLabel('You’re Sunita’s').selectOption('Son');
    await page.getByRole('button', { name: 'Finish with a passkey' }).click();
    await signIn(page, rohan, 'a passkey');
    await expect(page.getByText(/sunita-\d+@homingbox\.net/).first()).toBeVisible();
    inbox = /sunita-\d+@homingbox\.net/.exec(await page.locator('main').innerText())?.[0] ?? '';
  });

  await test.step('Sunita confirms that our email reached her', async () => {
    const hers = await browser.newPage(beforeScripts);
    await hers.goto(linkIn(await app.emailTo(sunita, /join/)));
    await hers.getByRole('button').click();
    await expect(hers.getByText('we know our emails reach you')).toBeVisible();
    await hers.close();
  });

  await test.step('she forwards a message, and is told to wait', async () => {
    await app.forward(
      `Sunita <${sunita}>`,
      inbox,
      'Hi Mom, it’s Rohan. This is my new number. Send $500 to rohan.k@examplebank today',
    );
    await app.emailTo(sunita, /Don’t send money or share any code yet/);
  });

  const check = linkIn(await app.emailTo(rohan, /Did you send this to Sunita\?/));

  await test.step('somebody else who has the link gets nowhere', async () => {
    const theirs = await browser.newPage();
    await theirs.goto(check);
    await signIn(theirs, 'someone@example.com', 'a passkey');
    await expect(theirs.getByRole('button', { name: 'No, I didn’t send this' })).toHaveCount(0);
    await expect(theirs.getByText('$500')).toHaveCount(0);
    await theirs.close();
  });

  await test.step('nor does somebody who can only read his email', async () => {
    const theirs = await browser.newPage();
    await theirs.goto(check);
    await signIn(theirs, rohan, 'an emailed code');
    await expect(theirs.getByRole('heading', { name: /passkey/ })).toBeVisible();
    await expect(theirs.getByText('$500')).toHaveCount(0);
    await theirs.close();
  });

  const phone = await browser.newPage();
  await test.step('Rohan says no, and she is told not to pay', async () => {
    await phone.goto(check);
    await signIn(phone, rohan, 'a passkey');
    await expect(phone.getByText('$500', { exact: true })).toBeVisible();
    await expect(phone.getByText('rohan.k@examplebank', { exact: true })).toBeVisible();
    await phone.getByRole('button', { name: 'No, I didn’t send this' }).click();
    await expect(phone.getByRole('heading', { name: 'You said no.' })).toBeVisible();
    await app.emailTo(sunita, /Rohan says they did NOT send this/);
  });

  await test.step('the link works once', async () => {
    await phone.goto(check);
    await expect(phone.getByRole('button', { name: 'No, I didn’t send this' })).toHaveCount(0);
  });

  await test.step('when it is him, she is told exactly what he confirmed', async () => {
    await app.forward(
      `Sunita <${sunita}>`,
      inbox,
      'Hi Mom, it’s Rohan. Can you send $40 to rohan.k@examplebank for lunch?',
    );
    await expect.poll(() => app.emails().filter(({ to }) => to === rohan).length).toBe(2);
    const [, second] = app.emails().filter(({ to }) => to === rohan);
    const storageState = await phone.context().storageState();
    const slow = await browser.newPage({ ...beforeScripts, storageState });
    await slow.goto(linkIn(second?.text ?? ''));
    await slow.getByRole('button', { name: 'Yes, I sent exactly this' }).click();
    await expect(slow.getByRole('heading', { name: 'You said yes.' })).toBeVisible();
    const reply = await app.emailTo(sunita, /Rohan confirmed they sent this/);
    expect(reply).toContain('$40');
    expect(reply).toContain('rohan.k@examplebank');
  });
});

test('a visitor plays Rohan in the live demo', async ({ app, page }) => {
  await page.goto('/demo/live');
  await page.getByRole('link', { name: /Start as Rohan/ }).click();
  await signIn(page, 'visitor@example.com', 'a passkey');
  await page
    .getByLabel('Or write one yourself')
    .fill('Hi Mom, it’s Rohan. This is my new number. Can you send $500 tonight?');
  await page.getByRole('button', { name: 'Send it', exact: true }).last().click();
  await page.getByRole('link', { name: 'Open it' }).click();
  await page.getByRole('button', { name: 'No, I didn’t send this' }).click();
  await page.getByRole('link', { name: 'See what Sunita is told' }).click();
  await expect(page.getByText('Don’t pay. Rohan did not send this')).toBeVisible();
  // She is made up, so nothing is sent to her address.
  expect(app.emails().map(({ to }) => to)).not.toContain('sunita@example.com');
});
