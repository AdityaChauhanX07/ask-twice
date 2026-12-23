import { enqueueIngest } from '@ask-twice/db';
import { verifyWebhook } from 'agentboxd';
import { z } from 'zod';
import { database } from '@/server/db';
import { env } from '@/server/env';

// The webhook is registered with `payload: "envelope"`, so events carry ids and never the mail.
const received = z.object({
  type: z.literal('message.received'),
  data: z.object({ message_id: z.string() }),
});

export async function POST(request: Request) {
  const body = await request.text();
  const genuine = verifyWebhook(
    request.headers.get('x-mailroom-signature') ?? '',
    request.headers.get('x-mailroom-timestamp') ?? '',
    body,
    env().AGENTBOXD_WEBHOOK_SECRET,
  );
  if (!genuine) return new Response(null, { status: 401 });

  const event = received.safeParse(JSON.parse(body));
  if (event.success) {
    const { boss } = await database();
    await enqueueIngest(boss, event.data.data.message_id);
  }
  return new Response(null, { status: 204 });
}
