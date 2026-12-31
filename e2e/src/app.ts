import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { testDatabase } from '@ask-twice/db/testing';
import { test as base, expect, type Page } from '@playwright/test';
import { ssojet, startFakes, webhookSecret } from './fakes.ts';

const port = 3210;
const appUrl = `http://localhost:${port}`;
const root = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

/** The production build of the web app and the worker, on a new database. */
async function startApp() {
  const database = await testDatabase();
  const fakes = await startFakes(appUrl);

  // Next.js leaves these out of the standalone server, see the Dockerfile.
  const web = root('apps/web/.next/standalone/apps/web');
  const dataKey = randomBytes(32);
  cpSync(root('apps/web/.next/static'), `${web}/.next/static`, { recursive: true });
  cpSync(root('apps/web/public'), `${web}/public`, { recursive: true });

  const env = {
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    LOG_LEVEL: 'error',
    FAKES_URL: fakes.address,
    MODEL_URL: fakes.address,
    DATABASE_URL: database.url,
    DATA_ENCRYPTION_KEY: dataKey.toString('base64'),
    APP_BASE_URL: appUrl,
    AGENTBOXD_API_KEY: 'mr_test',
    AGENTBOXD_WEBHOOK_SECRET: webhookSecret,
    SSOJET_DOMAIN: ssojet,
    SSOJET_CLIENT_ID: 'cli_test',
    SSOJET_CLIENT_SECRET: 'secret',
    SSOJET_SESSION_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  };
  const run = (script: string): ChildProcess =>
    spawn(process.execPath, ['--import', new URL('outside.mjs', import.meta.url).href, script], {
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
  const stop = async (child: ChildProcess) => {
    child.kill();
    await new Promise((done) => child.exitCode ?? child.once('exit', done));
  };
  const startWorker = () => run(root('apps/worker/src/index.ts'));
  const server = run(`${web}/server.js`);
  let worker = startWorker();

  await expect
    .poll(
      () =>
        fetch(`${appUrl}/healthz`).then(
          ({ status }) => status,
          () => 0,
        ),
      { timeout: 30_000 },
    )
    .toBe(200);

  return {
    ...fakes,
    db: database.db,
    dataKey,

    async restartWorker(whileOff: () => Promise<unknown>) {
      await stop(worker);
      await whileOff();
      worker = startWorker();
    },

    /** An email as Agentboxd would announce it. */
    async forward(from: string, to: string, text: string) {
      const id = fakes.receive(from, to, text);
      expect(await fakes.deliverWebhook(id)).toBe(204);
      return id;
    },

    /** Waits for an email to arrive, and returns its text. */
    async emailTo(address: string, subjectOrText: RegExp) {
      const find = () =>
        fakes
          .emails()
          .find(
            ({ to, subject, text }) => to === address && subjectOrText.test(`${subject}\n${text}`),
          );
      await expect.poll(find, { message: `${subjectOrText} for ${address}` }).toBeTruthy();
      return find()?.text ?? '';
    },

    async stop() {
      await Promise.all([server, worker].map(stop));
      await fakes.close();
      await database.drop();
    },
  };
}

type App = Awaited<ReturnType<typeof startApp>>;

export const test = base.extend<{ noErrors: undefined }, { app: App }>({
  app: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright wants the first argument destructured
    async ({}, use) => {
      const app = await startApp();
      await use(app);
      await app.stop();
    },
    { scope: 'worker', auto: true },
  ],
  // A script that fails or that the content security policy blocks fails the test.
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', ({ message }) => errors.push(message));
      page.on('console', (entry) => {
        if (entry.type() === 'error' && !entry.text().includes('status of 404')) {
          errors.push(entry.text());
        }
      });
      await use(undefined);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export async function signIn(page: Page, email: string, how: 'a passkey' | 'an emailed code') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: `Continue with ${how}` }).click();
}

export const linkIn = (email: string) => /http:\/\/localhost\S+/.exec(email)?.[0] ?? '';
