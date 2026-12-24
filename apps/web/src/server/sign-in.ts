import { getSession } from '@ssojet/nextjs';
import { redirect } from 'next/navigation';
import { passkeyUsed } from './passkey';

/** Who is signed in. `passkeyId` is null if they got in with an emailed code. */
export type SignIn = { sub: string; email: string; passkeyId: string | null; at: Date };

async function currentSession() {
  const session = await getSession();
  if (!session) return null;
  const { idToken, user } = session;
  const { sub, iat, email } = user;
  if (typeof iat !== 'number' || typeof email !== 'string') {
    throw new Error('SSOJet sent an ID token without iat or email');
  }
  return { idToken, sub, iat, email: email.toLowerCase() };
}

export async function currentSignIn(): Promise<SignIn | null> {
  const session = await currentSession();
  if (!session) return null;
  const { idToken, sub, iat, email } = session;
  const passkeyId = await passkeyUsed({ idToken, user: { sub, iat } });
  return { sub, email, passkeyId, at: new Date(iat * 1000) };
}

export const loginUrl = (returnTo: string) =>
  `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

export async function requireSignIn(returnTo: string): Promise<SignIn> {
  return (await currentSignIn()) ?? redirect(loginUrl(returnTo));
}

/**
 * The address of whoever is signed in, with a passkey or with an emailed code. That is enough for a
 * parent: it shows they can use this mailbox, and forwarding us an email shows no more than that.
 */
export async function requireAddress(returnTo: string): Promise<string> {
  const session = await currentSession();
  return session?.email ?? redirect(loginUrl(returnTo));
}
