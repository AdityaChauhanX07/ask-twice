import { randomUUID } from 'node:crypto';
import type { OutboundTemplate } from '@ask-twice/core';
import type { PgBoss } from 'pg-boss';
import type { Tx } from './client.ts';
import { enqueue } from './jobs.ts';
import { type members, outboundMessages } from './schema.ts';

/** What an email is about. Everything it says is looked up from here when it is sent. */
type Subject =
  { caseId: string; checkId?: string } | { inviteId: string } | { auditEventId: number };

type Email = Subject & {
  template: OutboundTemplate;
  to: Pick<typeof members.$inferSelect, 'id' | 'locale'>;
};

/** Queues an email. Nobody gets the same template twice about one thing, so repeating it is harmless. */
export async function queueEmail(boss: PgBoss, tx: Tx, { template, to, ...subject }: Email) {
  const outboundId = randomUUID();
  const about =
    'caseId' in subject
      ? subject.caseId
      : 'inviteId' in subject
        ? subject.inviteId
        : subject.auditEventId;
  const queued = await tx
    .insert(outboundMessages)
    .values({
      ...subject,
      id: outboundId,
      template,
      memberId: to.id,
      locale: to.locale,
      idempotencyKey: `${about}:${template}:${to.id}`,
    })
    .onConflictDoNothing({ target: outboundMessages.idempotencyKey })
    .returning({ id: outboundMessages.id });
  if (queued.length > 0) await enqueue(boss, tx, 'send', { outboundId });
}
