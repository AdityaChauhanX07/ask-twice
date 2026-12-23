'use server';

import { requireUser } from '@ssojet/nextjs';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { answerCheck } from '@/server/checks';

const answers = z.enum(['yes', 'no', 'not_sure']);

export async function answer(token: string, form: FormData) {
  const path = `/check/${token}`;
  const { sub } = await requireUser({ returnTo: path });
  await answerCheck(token, sub, answers.parse(form.get('answer')));
  // Whatever happened, the page now shows where the check stands.
  revalidatePath(path);
}
