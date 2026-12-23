import { attachments, type Db, type messages, unseal } from '@ask-twice/db';
import { eq } from 'drizzle-orm';

/** Everything we could read of a message: its own text, then its screenshots in order. */
export async function readableText(
  db: Db,
  message: Pick<typeof messages.$inferSelect, 'id' | 'rawTextEnc'>,
  dataKey: Buffer,
) {
  const files = await db
    .select()
    .from(attachments)
    .where(eq(attachments.messageId, message.id))
    .orderBy(attachments.position);
  const parts = [
    message.rawTextEnc && unseal(message.rawTextEnc, message.id, dataKey),
    ...files.map((file) => file.ocrTextEnc && unseal(file.ocrTextEnc, file.id, dataKey)),
  ];
  return {
    text: parts.filter((part) => part?.trim()).join('\n\n'),
    partlyUnread: parts.includes(null),
  };
}
