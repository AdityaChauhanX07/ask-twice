import { attachments, type messages, unseal, unsealBytes } from '@ask-twice/db';
import { DEFAULT_BASE_URL } from 'agentboxd';
import { and, eq } from 'drizzle-orm';
import { database } from './db';
import { env } from './env';

// Anything else, SVG above all, could run a stranger's script on our domain.
const pictures = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/heic'];

type Message = Pick<typeof messages.$inferSelect, 'id' | 'rawTextEnc' | 'contentDeletedAt'>;

/** The forwarded message as the parent got it. `screenshots` are positions, see `picture`. */
export async function originalMessage({ id, rawTextEnc, contentDeletedAt }: Message) {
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
    deleted: contentDeletedAt !== null,
  };
}

/** Passes on a picture the parent sent. Whoever calls this has checked that they may see it. */
export async function picture(messageId: string, position: string) {
  const { db } = await database();
  const [file] = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.messageId, messageId), eq(attachments.position, Number(position))));
  if (!file || !pictures.includes(file.contentType)) return new Response(null, { status: 404 });

  const { DATA_ENCRYPTION_KEY, AGENTBOXD_API_KEY } = env();
  if (file.imageEnc) {
    const image = unsealBytes(file.imageEnc, file.id, DATA_ENCRYPTION_KEY);
    return show(new Uint8Array(image), file.contentType);
  }
  const response = await fetch(`${DEFAULT_BASE_URL}/v1/attachments/${file.providerAttachmentId}`, {
    headers: { authorization: `Bearer ${AGENTBOXD_API_KEY}` },
  });
  if (!response.ok) return new Response(null, { status: 502 });
  return show(response.body, file.contentType);
}

const show = (body: BodyInit | null, contentType: string) =>
  new Response(body, {
    headers: {
      'content-type': contentType,
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  });
