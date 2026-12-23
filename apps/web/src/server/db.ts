import { connect, jobQueue } from '@ask-twice/db';
import { env } from './env';

async function open() {
  const { DATABASE_URL } = env();
  const onError = (error: Error) => console.error('database connection lost:', error.message);

  // The web app only adds jobs. Running and maintaining the queues is the worker's business.
  const boss = jobQueue(DATABASE_URL, { supervise: false, schedule: false });
  boss.on('error', onError);
  await boss.start();
  return { boss, ...connect(DATABASE_URL, onError) };
}

// Kept on globalThis so hot reloads in development don't leak a pool each time.
const shared = globalThis as { askTwice?: ReturnType<typeof open> };

export function database() {
  shared.askTwice ??= open().catch((error) => {
    shared.askTwice = undefined;
    throw error;
  });
  return shared.askTwice;
}
