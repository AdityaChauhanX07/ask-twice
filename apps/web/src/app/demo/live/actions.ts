'use server';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { redirect } from 'next/navigation';
import { sendAsSunita } from '@/server/demo';
import { loginUrl, requireSignIn } from '@/server/sign-in';
import { samples } from './samples';

export async function sendSample(id: string) {
  const sample = samples.find((candidate) => candidate.id === id);
  if (!sample) redirect('/demo/live');
  if (!('picture' in sample)) return send(sample.text, []);
  await send('', [await readFile(join(process.cwd(), 'public/pictures', sample.picture))]);
}

export async function sendOwn(form: FormData) {
  const text = String(form.get('text') ?? '').trim();
  if (text === '' || text.length > 2000) redirect('/demo/live?problem=length');
  await send(text, []);
}

async function send(text: string, pictures: Buffer[]) {
  const signIn = await requireSignIn('/demo/live');
  if (!signIn.passkeyId) redirect(loginUrl('/demo/live'));
  const { problem } = await sendAsSunita(signIn, text, pictures);
  redirect(problem ? `/demo/live?problem=${problem}` : '/demo/live');
}
