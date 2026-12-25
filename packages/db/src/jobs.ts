import { sql } from 'drizzle-orm';
import { type ConstructorOptions, fromDrizzle, PgBoss, type Queue } from 'pg-boss';
import type { Tx } from './client.ts';

// Job payloads are ids only. Message text never goes through the queue tables.
export type Jobs = {
  ingest: { messageId: string };
  route: { messageId: string };
  extract: { messageId: string };
  send: { outboundId: string };
  /** `after` is the check that went unanswered. */
  escalate: { caseId: string; after: number };
  timeout: { caseId: string };
  reconcile: Record<string, never>;
  heartbeat: Record<string, never>;
  purge: Record<string, never>;
};

export const queues: Record<keyof Jobs, Omit<Queue, 'name'>> = {
  // Exclusive: one queued or running job per message, however often it is announced.
  ingest: {
    policy: 'exclusive',
    retryLimit: 6,
    retryDelay: 2,
    retryBackoff: true,
    expireInSeconds: 60,
  },
  // Listed before extract because a dead letter queue has to exist first.
  route: { retryLimit: 8, retryDelay: 2, retryBackoff: true, expireInSeconds: 60 },
  // Reading screenshots and running a 4B model on a CPU can take a minute or two. If it keeps
  // failing, route takes over without the model's answer.
  extract: {
    retryLimit: 3,
    retryDelay: 5,
    retryBackoff: true,
    expireInSeconds: 300,
    deadLetter: 'route',
  },
  send: { retryLimit: 8, retryDelay: 2, retryBackoff: true, expireInSeconds: 60 },
  escalate: { retryLimit: 8, retryDelay: 2, retryBackoff: true, expireInSeconds: 60 },
  timeout: { retryLimit: 8, retryDelay: 2, retryBackoff: true, expireInSeconds: 60 },
  // Runs every minute anyway, so a failed run is not worth retrying.
  reconcile: { retryLimit: 0, expireInSeconds: 50, deleteAfterSeconds: 3600 },
  heartbeat: { retryLimit: 0, expireInSeconds: 50, deleteAfterSeconds: 3600 },
  purge: { retryLimit: 0, expireInSeconds: 60 },
};

/** The migration installs the pg-boss schema as its owner. The app's role can't alter it. */
export function jobQueue(connectionString: string, options?: ConstructorOptions) {
  return new PgBoss({ connectionString, migrate: false, createSchema: false, ...options });
}

/** Queues a job that exists only if the transaction commits. */
export function enqueue<Q extends keyof Jobs>(
  boss: PgBoss,
  tx: Tx,
  queue: Q,
  job: Jobs[Q],
  options?: { startAfter: Date },
) {
  return boss.send(queue, job, { ...options, db: fromDrizzle(tx, sql) });
}

/** What we promise a parent, counted from when their message came in. */
const replyMinutes = 20;

/** Has the worker tell the parent something in time, whatever the case is still waiting for. */
export function scheduleTimeout(boss: PgBoss, tx: Tx, caseId: string) {
  const startAfter = new Date(Date.now() + replyMinutes * 60_000);
  return enqueue(boss, tx, 'timeout', { caseId }, { startAfter });
}

export function enqueueIngest(boss: PgBoss, messageId: string) {
  return boss.send('ingest', { messageId } satisfies Jobs['ingest'], { singletonKey: messageId });
}
