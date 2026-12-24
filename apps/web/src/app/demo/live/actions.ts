'use server';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locale } from '@ask-twice/core';
import { redirect } from 'next/navigation';
import { sendAsSunita } from '@/server/demo';
import { loginUrl, requireSignIn } from '@/server/sign-in';
import { liveSamples } from './samples';

export async function sendSample(locale: Locale, id: string) {
  const sample = liveSamples[locale].find((candidate) => candidate.id === id);
  if (!sample) redirect('/demo/live');
  if (!sample.picture) return send(locale, sample.text, []);
  await send(locale, '', [await readFile(join(process.cwd(), 'public/pictures', sample.picture))]);
}

export async function sendOwn(locale: Locale, form: FormData) {
  const text = String(form.get('text') ?? '').trim();
  if (text === '' || text.length > 2000) redirect('/demo/live?problem=length');
  await send(locale, text, []);
}

async function send(locale: Locale, text: string, pictures: Buffer[]) {
  const signIn = await requireSignIn('/demo/live');
  if (!signIn.passkeyId) redirect(loginUrl('/demo/live'));
  const { problem } = await sendAsSunita(signIn, locale, text, pictures);
  redirect(problem ? `/demo/live?problem=${problem}` : '/demo/live');
}
