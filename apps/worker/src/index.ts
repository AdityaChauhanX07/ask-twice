import { connect, type Jobs, jobQueue } from '@ask-twice/db';
import { Agentboxd } from 'agentboxd';
import { pino } from 'pino';
import { escalate, timeout } from './checks.ts';
import type { Deps } from './deps.ts';
import { env } from './env.ts';
import { extract } from './extract.ts';
import { ingest } from './ingest.ts';
import { agentboxdMail } from './mail.ts';
import { llamaServer } from './model.ts';
import { readImage } from './ocr.ts';
import { purge } from './purge.ts';
import { reconcile } from './reconcile.ts';
import { route } from './route.ts';
import { send } from './send.ts';

const log = pino({ level: env.LOG_LEVEL });
const { db, close } = connect(env.DATABASE_URL, (err) =>
  log.error({ err }, 'database connection lost'),
);
const boss = jobQueue(env.DATABASE_URL);
const mail = agentboxdMail(new Agentboxd({ apiKey: env.AGENTBOXD_API_KEY }), env.AGENTBOXD_API_KEY);
const model = llamaServer(env.MODEL_URL);
const deps: Deps = {
  db,
  boss,
  mail,
  model,
  readImage,
  log,
  dataKey: env.DATA_ENCRYPTION_KEY,
  appUrl: env.APP_BASE_URL,
};

function work<Q extends keyof Jobs>(
  queue: Q,
  handler: (deps: Deps, job: Jobs[Q]) => Promise<void>,
) {
  // Waits between jobs only once the queue is empty, so that a pile of messages is answered quickly.
  const options = { pollingIntervalSeconds: 1, burstWhenBatchFull: true };
  return boss.work<Jobs[Q]>(queue, options, async (jobs) => {
    for (const { id, data, retryCount } of jobs) {
      try {
        await handler(deps, data);
      } catch (err) {
        log.error({ err, queue, job: id, retryCount }, 'job failed');
        throw err;
      }
    }
  });
}

boss.on('error', (err) => log.error({ err }, 'job queue error'));
await boss.start();
await work('ingest', ingest);
await work('extract', extract);
await work('route', route);
await work('send', send);
await work('escalate', escalate);
await work('timeout', timeout);
await work('reconcile', reconcile);
await work('purge', purge);
await work('heartbeat', ({ model }) => model.ping());
await boss.schedule('reconcile', '* * * * *');
await boss.schedule('purge', '17 * * * *');
// The server may have been off for days.
await boss.send('purge', {});
await boss.schedule('heartbeat', '* * * * *');
log.info('worker started');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await boss.stop();
    await close();
  });
}
