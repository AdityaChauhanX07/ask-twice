'use server';

import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { askContact, callScam, closeCase } from '@/server/cases';
import { findGuardian } from '@/server/families';
import { loginUrl, requireSignIn } from '@/server/sign-in';

export async function decide(familyId: string, caseId: string, form: FormData) {
  const path = `/family/${familyId}/cases/${caseId}`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) redirect(loginUrl(path));
  const { guardian } = (await findGuardian(familyId, signIn, { demo: true })) ?? notFound();

  switch (form.get('decision')) {
    case 'scam':
      await callScam(guardian, caseId);
      break;
    case 'close':
      await closeCase(guardian, caseId);
      break;
    case 'ask':
      await askContact(guardian, caseId, String(form.get('contact')));
  }
  revalidatePath(path);
}
