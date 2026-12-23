import { attachments } from '@ask-twice/db';
import { DEFAULT_BASE_URL } from 'agentboxd';
import { and, eq } from 'drizzle-orm';
import { findCheck } from '@/server/checks';
import { database } from '@/server/db';
import { env } from '@/server/env';
import { currentSignIn } from '@/server/sign-in';

// Anything else, SVG above all, could run a stranger's script on our domain.
const pictures = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/heic'];

type Context = { params: Promise<{ token: string; position: string }> };

/** The original picture from the email, for the one person the check was sent to. */
export async function GET(_request: Request, { params }: Context) {
  const { token, position } = await params;
  const signIn = await currentSignIn();
  const found = signIn && (await findCheck(token, signIn));
  if (!found) return new Response(null, { status: 404 });

  const { db } = await database();
  const [file] = await db
    .select()
    .from(attachments)
    .where(
      and(eq(attachments.messageId, found.message.id), eq(attachments.position, Number(position))),
    );
  if (!file || !pictures.includes(file.contentType)) return new Response(null, { status: 404 });

  const picture = await fetch(`${DEFAULT_BASE_URL}/v1/attachments/${file.providerAttachmentId}`, {
    headers: { authorization: `Bearer ${env().AGENTBOXD_API_KEY}` },
  });
  if (!picture.ok) return new Response(null, { status: 502 });
  return new Response(picture.body, {
    headers: {
      'content-type': file.contentType,
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    },
  });
}
