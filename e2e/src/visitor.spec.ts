import { expect, signIn, test } from './app.ts';

test('a visitor connects the real Rohan, in either language', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('wants $500')).toBeVisible();
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByText('wants ₹20,000')).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();

  await page.getByRole('button', { name: 'Or connect him for me' }).click();
  await page.getByRole('button', { name: 'No, I didn’t' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('It wasn’t him.');
  await expect(page.getByText('She keeps her $500.')).toBeVisible();
});

test('a sign-in that fails can be started again', async ({ page }) => {
  await page.goto('/auth/callback?code=used&state=used');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'That sign-in didn’t go through.',
  );
  await page.getByRole('link', { name: 'Sign in again' }).click();
  await signIn(page, 'late@example.com', 'a passkey');
  await expect(page).toHaveURL(/\/family/);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const [answer, told] of [
    ['No, I didn’t send', 'Don’t pay. Rohan did not send this'],
    ['Yes, I sent', 'Rohan says they sent this'],
  ] as const) {
    test(`the demo shows what Sunita is told after “${answer}”`, async ({ page }) => {
      await page.goto('/demo');
      await page.getByRole('button', { name: 'Send it to us' }).click();
      await page.getByText('Did you send this to Sunita?').click();
      await page.getByText('Touch to use').click();
      await page.getByRole('button', { name: answer }).click();
      await page.getByRole('button', { name: 'Sunita’s phone' }).click();
      await expect(page.getByText(told).first()).toBeVisible();
    });
  }

  for (const path of ['/', '/demo', '/family/new', '/scores', '/privacy', '/no-such-page']) {
    test(`${path} fits the screen`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const tooWide = () => document.documentElement.scrollWidth > window.innerWidth;
      expect(await page.evaluate(tooWide)).toBe(false);
    });
  }
});
