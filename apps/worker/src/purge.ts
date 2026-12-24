import { families } from '@ask-twice/db';
import { and, eq, lt } from 'drizzle-orm';
import type { Deps } from './deps.ts';

const DEMO_MS = 24 * 60 * 60 * 1000;

/** Deletes what we have no more reason to keep. */
export async function purge({ db }: Deps) {
  const yesterday = new Date(Date.now() - DEMO_MS);
  await db
    .delete(families)
    .where(and(eq(families.isSandbox, true), lt(families.createdAt, yesterday)));
}
