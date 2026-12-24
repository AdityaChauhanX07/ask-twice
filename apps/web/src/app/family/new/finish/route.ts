import { redirect } from 'next/navigation';
import { dropDraft, readDraft } from '@/server/draft';
import { createFamily } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';

/** Where signing in leads after the setup form. */
export async function GET() {
  const signIn = await requireSignIn('/family/new/finish');
  const family = await readDraft();
  // The form explains what is missing.
  if (!family || !signIn.passkeyId) redirect('/family/new');

  const { familyId, problem } = await createFamily(signIn, family);
  if (!familyId) redirect(`/family/new?problem=${problem}`);
  await dropDraft();
  redirect(`/family/${familyId}/people?outcome=created`);
}
