import { randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';
import { audit } from './audit.ts';
import type { Tx } from './client.ts';
import { enqueue, scheduleTimeout } from './jobs.ts';
import { attachments, cases, type members } from './schema.ts';

/** How many messages one parent can have checked in a day, by email and again on our page. */
export const maxMessagesPerDay = 20;

type Sent = {
  messageId: string;
  parent: Pick<typeof members.$inferSelect, 'id' | 'familyId'>;
  files: (typeof attachments.$inferInsert)[];
};

/** Opens a case for a message a parent sent us and has it read. Returns the case's id. */
export async function openCase(boss: PgBoss, tx: Tx, { messageId, parent, files }: Sent) {
  const caseId = randomUUID();
  const { familyId } = parent;
  if (files.length > 0) await tx.insert(attachments).values(files);
  await tx.insert(cases).values({ id: caseId, familyId, messageId });
  await audit(tx, {
    familyId,
    caseId,
    actor: `member:${parent.id}`,
    action: 'case.opened',
    details: { attachments: files.length },
  });
  await enqueue(boss, tx, 'extract', { messageId });
  await scheduleTimeout(boss, tx, caseId);
  return caseId;
}
