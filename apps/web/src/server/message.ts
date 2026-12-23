import { attachments, type messages, unseal } from '@ask-twice/db';
import { DEFAULT_BASE_URL } from 'agentboxd';
import { and, eq } from 'drizzle-orm';
import { database } from './db';
import { env } from './env';

// Anything else, SVG above all, could run a stranger's script on our domain.
const pictures = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/heic'];

type Message = Pick<typeof messages.$inferSelect, 'id' | 'rawTextEnc'>;

/** The forwarded message as the parent got it. `screenshots` are positions, see `picture`. */
export async function originalMessage({ id, rawTextEnc }: Message) {
  const { db } = await database();
  const files = await db
    .select({ position: attachments.position, contentType: attachments.contentType })
    .from(attachments)
    .where(eq(attachments.messageId, id))
    .orderBy(attachments.position);
  const screenshots = files.filter(({ contentType }) => pictures.includes(contentType));
  const text = rawTextEnc && unseal(rawTextEnc, id, env().DATA_ENCRYPTION_KEY);
  return {
    text: text?.trim() ?? '',
    screenshots: screenshots.map(({ position }) => position),
    otherFiles: files.length - screenshots.length,
  };
}

/** Passes on a picture from the email. Whoever calls this has checked that they may see it. */
export async function picture(messageId: string, position: string) {
  const { db } = await database();
  const [file] = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.messageId, messageId), eq(attachments.position, Number(position))));
  if (!file || !pictures.includes(file.contentType)) return new Response(null, { status: 404 });

  const response = await fetch(`${DEFAULT_BASE_URL}/v1/attachments/${file.providerAttachmentId}`, {
    headers: { authorization: `Bearer ${env().AGENTBOXD_API_KEY}` },
  });
  if (!response.ok) return new Response(null, { status: 502 });
  return new Response(response.body, {
    headers: {
      'content-type': file.contentType,
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  });
}
