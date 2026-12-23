import { sql } from 'drizzle-orm';
import { type ConstructorOptions, fromDrizzle, PgBoss, type QueueOptions } from 'pg-boss';
import type { Tx } from './client.ts';

// Job payloads are ids only. Message text never goes through the queue tables.
export type Jobs = {
  ingest: { inboxId: string; messageId: string };
  send: { outboundId: string };
  reconcile: Record<string, never>;
};

export const queues: Record<keyof Jobs, QueueOptions> = {
  ingest: { retryLimit: 6, retryDelay: 2, retryBackoff: true, expireInSeconds: 60 },
  send: { retryLimit: 8, retryDelay: 2, retryBackoff: true, expireInSeconds: 60 },
  // Runs every minute anyway, so a failed run is not worth retrying.
  reconcile: { retryLimit: 0, expireInSeconds: 50, deleteAfterSeconds: 3600 },
};

/** The migration installs the pg-boss schema as its owner. The app's role can't alter it. */
export function jobQueue(connectionString: string, options?: ConstructorOptions) {
  return new PgBoss({ connectionString, migrate: false, createSchema: false, ...options });
}

/** Queues a job that exists only if the transaction commits. */
export function enqueue<Q extends keyof Jobs>(boss: PgBoss, tx: Tx, queue: Q, job: Jobs[Q]) {
  return boss.send(queue, job, { db: fromDrizzle(tx, sql) });
}
