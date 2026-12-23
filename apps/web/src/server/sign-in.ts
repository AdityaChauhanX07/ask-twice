import { getSession } from '@ssojet/nextjs';
import { redirect } from 'next/navigation';
import { passkeyUsed } from './passkey';

/** Who is signed in. `passkeyId` is null if they got in with an emailed code. */
export type SignIn = { sub: string; passkeyId: string | null };

export async function currentSignIn(): Promise<SignIn | null> {
  const session = await getSession();
  if (!session) return null;
  const { idToken, user } = session;
  const { sub, iat } = user;
  if (typeof iat !== 'number') throw new Error('SSOJet sent an ID token without iat');
  return { sub, passkeyId: await passkeyUsed({ idToken, user: { sub, iat } }) };
}

export const loginUrl = (returnTo: string) =>
  `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

export async function requireSignIn(returnTo: string): Promise<SignIn> {
  return (await currentSignIn()) ?? redirect(loginUrl(returnTo));
}
