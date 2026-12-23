import { getSession } from '@ssojet/nextjs';
import { redirect } from 'next/navigation';
import { passkeyUsed } from './passkey';

/** Who is signed in. `passkeyId` is null if they got in with an emailed code. */
export type SignIn = { sub: string; email: string; passkeyId: string | null; at: Date };

export async function currentSignIn(): Promise<SignIn | null> {
  const session = await getSession();
  if (!session) return null;
  const { idToken, user } = session;
  const { sub, iat, email } = user;
  if (typeof iat !== 'number' || typeof email !== 'string') {
    throw new Error('SSOJet sent an ID token without iat or email');
  }
  const passkeyId = await passkeyUsed({ idToken, user: { sub, iat } });
  return { sub, email: email.toLowerCase(), passkeyId, at: new Date(iat * 1000) };
}

export const loginUrl = (returnTo: string) =>
  `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

export async function requireSignIn(returnTo: string): Promise<SignIn> {
  return (await currentSignIn()) ?? redirect(loginUrl(returnTo));
}
