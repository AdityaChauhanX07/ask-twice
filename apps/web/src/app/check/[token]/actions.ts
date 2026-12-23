'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { answerCheck } from '@/server/checks';
import { requireSignIn } from '@/server/sign-in';

const answers = z.enum(['yes', 'no', 'not_sure']);

export async function answer(token: string, form: FormData) {
  const path = `/check/${token}`;
  await answerCheck(token, await requireSignIn(path), answers.parse(form.get('answer')));
  // Whatever happened, the page now shows where the check stands.
  revalidatePath(path);
}
