'use server';

import { revalidatePath } from 'next/cache';
import { confirmParent, join } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';

// Whatever happens, the page then shows where the invite stands.
export async function confirm(token: string) {
  await confirmParent(token);
  revalidatePath(`/join/${token}`);
}

export async function accept(token: string) {
  const path = `/join/${token}`;
  await join(token, await requireSignIn(path));
  revalidatePath(path);
}
