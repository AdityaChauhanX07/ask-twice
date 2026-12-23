import { randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';
import type { Tx } from './client.ts';
import { enqueue } from './jobs.ts';
import { type members, outboundMessages } from './schema.ts';

type Email = Pick<typeof outboundMessages.$inferInsert, 'caseId' | 'template' | 'checkId'> & {
  to: Pick<typeof members.$inferSelect, 'id' | 'locale'>;
};

/** Queues an email. Nobody gets the same template twice for one case, so queuing again is harmless. */
export async function queueEmail(boss: PgBoss, tx: Tx, { to, ...email }: Email) {
  const outboundId = randomUUID();
  const queued = await tx
    .insert(outboundMessages)
    .values({
      ...email,
      id: outboundId,
      memberId: to.id,
      locale: to.locale,
      idempotencyKey: `${email.caseId}:${email.template}:${to.id}`,
    })
    .onConflictDoNothing({ target: outboundMessages.idempotencyKey })
    .returning({ id: outboundMessages.id });
  if (queued.length > 0) await enqueue(boss, tx, 'send', { outboundId });
}
