'use server';

import { saveDraft } from '@/server/draft';
import { newFamily } from '@/server/forms';
import { currentSignIn, loginUrl } from '@/server/sign-in';

const finishing = '/family/new/finish';

/** Checks the form, and says where to go next: to sign in, or straight on if they already have. */
export async function keep(filledIn: unknown): Promise<{ problem: string } | { next: string }> {
  const family = newFamily.safeParse(filledIn);
  if (!family.success) return { problem: 'invalid' };
  await saveDraft(family.data);
  const signIn = await currentSignIn();
  return { next: signIn?.passkeyId ? finishing : loginUrl(finishing) };
}
