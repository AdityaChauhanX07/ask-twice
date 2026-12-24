import { extractionSchema } from '@ask-twice/core';
import {
  attachments,
  enqueue,
  extractions,
  type Jobs,
  messages,
  seal,
  unsealBytes,
} from '@ask-twice/db';
import { and, eq, isNull, like } from 'drizzle-orm';
import type { Deps } from './deps.ts';
import { readableText } from './text.ts';

/** Reads a forwarded message, screenshots included, and records what the model says it asks for. */
export async function extract(deps: Deps, { messageId }: Jobs['extract']) {
  const { db, boss, model, log, dataKey } = deps;
  const [message] = await db.select().from(messages).where(eq(messages.id, messageId));
  if (!message) return;

  await readScreenshots(deps, messageId);
  const { text } = await readableText(db, message, dataKey);
  if (text === '') {
    await db.transaction((tx) => enqueue(boss, tx, 'route', { messageId }));
    return;
  }

  const started = performance.now();
  const { version, reply } = await model.extract(text);
  const latencyMs = Math.round(performance.now() - started);
  const output = parseJson(reply);
  const { success: schemaValid } = extractionSchema.safeParse(output);
  if (!schemaValid) log.warn({ messageId, version }, 'model reply does not match the schema');

  await db.transaction(async (tx) => {
    await tx
      .insert(extractions)
      .values({ messageId, modelVersion: version, output, schemaValid, latencyMs });
    await enqueue(boss, tx, 'route', { messageId });
  });
}

async function readScreenshots({ db, mail, readImage, dataKey }: Deps, messageId: string) {
  // A retry finds some already read.
  const unread = await db
    .select()
    .from(attachments)
    .where(
      and(
        eq(attachments.messageId, messageId),
        like(attachments.contentType, 'image/%'),
        isNull(attachments.ocrTextEnc),
      ),
    );
  for (const { id, providerAttachmentId, imageEnc } of unread) {
    const image = providerAttachmentId
      ? await mail.attachment(providerAttachmentId)
      : imageEnc && unsealBytes(imageEnc, id, dataKey);
    const reading = image && (await readImage(image));
    if (!reading) continue;
    await db
      .update(attachments)
      .set({ ocrTextEnc: seal(reading.text, id, dataKey), ocrConfidence: reading.confidence })
      .where(eq(attachments.id, id));
  }
}

// A reply cut off at the token limit is not valid JSON.
function parseJson(reply: string): unknown {
  try {
    return JSON.parse(reply);
  } catch {
    return null;
  }
}
