import { hashToken, passkeyUses } from '@ask-twice/db';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { database } from './db';
import { env } from './env';

/** The parts of an SSOJet session that say who signed in, and when. */
type Session = { idToken: string; user: { sub: string; iat: number } };

// A token follows the passkey prompt by about a second. Slow phones get some room.
const longestGapMs = 10_000;

/**
 * The id of the passkey this session began with, or null if it began some other way.
 *
 * SSOJet also signs people in with a code sent by email, and its tokens don't say which it was. It
 * does record when each passkey was last used, so we match that to the time the token was issued.
 */
export async function passkeyUsed({ idToken, user }: Session): Promise<string | null> {
  const { db } = await database();
  const session = hashToken(idToken);
  const [known] = await db.select().from(passkeyUses).where(eq(passkeyUses.session, session));
  if (known) return known.contested ? null : known.passkeyId;

  const passkey = (await listPasskeys(user.sub)).find(({ usedAt }) => {
    // iat is in whole seconds, rounded down.
    const gap = user.iat * 1000 - usedAt.getTime();
    return gap > -1000 && gap < longestGapMs;
  });
  if (!passkey) return null;

  // One use of a passkey is one sign-in. If a second session claims the same use, somebody is
  // signing in with an emailed code alongside the real person, and we can't tell which is which.
  const [use] = await db
    .insert(passkeyUses)
    .values({ passkeyId: passkey.id, usedAt: passkey.usedAt, session })
    .onConflictDoUpdate({
      target: [passkeyUses.passkeyId, passkeyUses.usedAt],
      set: {
        contested: sql`${passkeyUses.contested} or ${passkeyUses.session} <> excluded.session`,
      },
    })
    .returning();
  return use && !use.contested ? use.passkeyId : null;
}

const tokenResponse = z.object({ access_token: z.string() });
const passkeysResponse = z.object({
  passkeys: z.array(
    z.object({ id: z.string(), created_at: z.string(), last_used_at: z.string().nullish() }),
  ),
});

async function listPasskeys(sub: string) {
  const { SSOJET_DOMAIN, SSOJET_CLIENT_ID, SSOJET_CLIENT_SECRET } = env();
  const login = Buffer.from(`${SSOJET_CLIENT_ID}:${SSOJET_CLIENT_SECRET}`).toString('base64');
  const { access_token } = tokenResponse.parse(
    await getJson(`https://${SSOJET_DOMAIN}/oauth2/token`, {
      method: 'POST',
      headers: { authorization: `Basic ${login}` },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'read' }),
    }),
  );
  const { passkeys } = passkeysResponse.parse(
    await getJson(
      `https://api.ssojet.com/api/v1/users/${encodeURIComponent(sub)}/passkeys?client_id=${encodeURIComponent(SSOJET_CLIENT_ID)}`,
      { headers: { authorization: `Bearer ${access_token}` } },
    ),
  );
  // Making a passkey is its first use, though SSOJet doesn't count it as one.
  return passkeys.map(({ id, created_at, last_used_at }) => ({
    id,
    usedAt: new Date(last_used_at ?? created_at),
  }));
}

async function getJson(url: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`SSOJet ${new URL(url).pathname}: HTTP ${response.status}`);
  return response.json();
}
