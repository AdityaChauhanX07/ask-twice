import { createHash } from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import type { Db, Tx } from './client.ts';
import { type AuditDetails, auditEvents, families } from './schema.ts';

type AuditEvent = {
  familyId: string;
  caseId?: string;
  /** `system`, or `member:<id>` for something a person did. */
  actor: string;
  action: string;
  details?: AuditDetails;
};

type Hashed = Omit<typeof auditEvents.$inferSelect, 'id' | 'hash'>;

function hashOf(event: Hashed): Buffer {
  // jsonb does not keep key order, so the details are sorted before hashing.
  const details = Object.entries(event.details).sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash('sha256')
    .update(
      JSON.stringify([
        event.prevHash?.toString('hex') ?? null,
        event.familyId,
        event.caseId,
        event.actor,
        event.action,
        details,
        event.createdAt.toISOString(),
      ]),
    )
    .digest();
}

/**
 * Adds an event to the family's hash chain and returns its id. Call it in the transaction that makes
 * the change.
 */
export async function audit(tx: Tx, { familyId, caseId, actor, action, details }: AuditEvent) {
  // One writer per family at a time, otherwise two events could follow the same predecessor.
  await tx
    .select({ id: families.id })
    .from(families)
    .where(eq(families.id, familyId))
    .for('no key update');

  const [last] = await tx
    .select({ hash: auditEvents.hash })
    .from(auditEvents)
    .where(eq(auditEvents.familyId, familyId))
    .orderBy(desc(auditEvents.id))
    .limit(1);

  const event = {
    familyId,
    caseId: caseId ?? null,
    actor,
    action,
    details: details ?? {},
    createdAt: new Date(),
    prevHash: last?.hash ?? null,
  };
  const [added] = await tx
    .insert(auditEvents)
    .values({ ...event, hash: hashOf(event) })
    .returning({ id: auditEvents.id });
  return (added as { id: number }).id;
}

/** The id of the first event that was altered or no longer follows its predecessor, or null. */
export async function findBrokenLink(db: Db, familyId: string): Promise<number | null> {
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.familyId, familyId))
    .orderBy(asc(auditEvents.id));

  let previous: Buffer | null = null;
  for (const event of events) {
    const follows = previous ? event.prevHash?.equals(previous) : event.prevHash === null;
    if (!follows || !hashOf(event).equals(event.hash)) return event.id;
    previous = event.hash;
  }
  return null;
}
