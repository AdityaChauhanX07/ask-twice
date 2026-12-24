'use server';

import { notFound, redirect } from 'next/navigation';
import {
  addMember,
  deleteFamily,
  findGuardian,
  inviteAgain,
  isFresh,
  removeMember,
} from '@/server/families';
import { newMember } from '@/server/forms';
import { loginUrl, requireSignIn } from '@/server/sign-in';

async function requireFreshGuardian(familyId: string) {
  const path = `/family/${familyId}/people`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId || !isFresh(signIn)) redirect(loginUrl(path));
  const found = await findGuardian(familyId, signIn);
  return found?.guardian ?? notFound();
}

export async function add(familyId: string, form: FormData) {
  const guardian = await requireFreshGuardian(familyId);
  const member = newMember.safeParse(Object.fromEntries(form));
  const outcome = member.success ? await addMember(guardian, member.data) : 'invalid';
  redirect(`/family/${familyId}/people?outcome=${outcome}`);
}

export async function remove(familyId: string, memberId: string) {
  const outcome = await removeMember(await requireFreshGuardian(familyId), memberId);
  redirect(`/family/${familyId}/people?outcome=${outcome}`);
}

export async function resend(familyId: string, memberId: string) {
  const outcome = await inviteAgain(await requireFreshGuardian(familyId), memberId);
  redirect(`/family/${familyId}/people?outcome=${outcome}`);
}

export async function deleteEverything(familyId: string) {
  await deleteFamily(await requireFreshGuardian(familyId));
  redirect('/family/deleted');
}
