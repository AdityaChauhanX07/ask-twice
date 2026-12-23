import { extractionSchema } from '@ask-twice/core';
import { attachments, extractions, type Jobs, messages, seal, unseal } from '@ask-twice/db';
import { eq } from 'drizzle-orm';
import type { Deps } from './deps.ts';

/** Reads a forwarded message, screenshots included, and records what the model says it asks for. */
export async function extract(deps: Deps, { messageId }: Jobs['extract']) {
  const { db, model, log, dataKey } = deps;
  const [message] = await db.select().from(messages).where(eq(messages.id, messageId));
  if (!message?.rawTextEnc) return;

  const parts = [unseal(message.rawTextEnc, message.id, dataKey)];
  const files = await db
    .select()
    .from(attachments)
    .where(eq(attachments.messageId, messageId))
    .orderBy(attachments.position);
  for (const file of files) {
    parts.push((await readAttachment(deps, file)) ?? '');
  }
  const text = parts.filter((part) => part.trim() !== '').join('\n\n');
  if (text === '') return;

  const started = performance.now();
  const { version, reply } = await model.extract(text);
  const latencyMs = Math.round(performance.now() - started);
  const output = parseJson(reply);
  const { success: schemaValid } = extractionSchema.safeParse(output);
  if (!schemaValid) log.warn({ messageId, version }, 'model reply does not match the schema');
  await db
    .insert(extractions)
    .values({ messageId, modelVersion: version, output, schemaValid, latencyMs });
}

async function readAttachment(
  { db, mail, readImage, dataKey }: Deps,
  file: typeof attachments.$inferSelect,
): Promise<string | null> {
  // Already read, by an earlier attempt that failed later on.
  if (file.ocrTextEnc) return unseal(file.ocrTextEnc, file.id, dataKey);
  if (!file.contentType.startsWith('image/')) return null;

  const reading = await readImage(await mail.attachment(file.providerAttachmentId));
  if (!reading) return null;
  await db
    .update(attachments)
    .set({
      ocrTextEnc: seal(reading.text, file.id, dataKey),
      ocrConfidence: reading.confidence,
    })
    .where(eq(attachments.id, file.id));
  return reading.text;
}

// A reply cut off at the token limit is not valid JSON.
function parseJson(reply: string): unknown {
  try {
    return JSON.parse(reply);
  } catch {
    return null;
  }
}
