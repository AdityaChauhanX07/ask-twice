'use server';

import { redirect } from 'next/navigation';
import { createFamily } from '@/server/families';
import { newFamily } from '@/server/forms';
import { loginUrl, requireSignIn } from '@/server/sign-in';

export async function create(form: FormData) {
  const signIn = await requireSignIn('/family/new');
  if (!signIn.passkeyId) redirect(loginUrl('/family/new'));
  const details = newFamily.safeParse(Object.fromEntries(form));
  if (!details.success) redirect('/family/new?problem=invalid');

  const { familyId, problem } = await createFamily(signIn, details.data);
  redirect(familyId ? `/family/${familyId}/people` : `/family/new?problem=${problem}`);
}
