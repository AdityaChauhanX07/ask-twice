'use server';

import { notFound, redirect } from 'next/navigation';
import { findParent, maxPictures, sendMessage } from '@/server/parents';
import { requireAddress } from '@/server/sign-in';

export async function upload(familyId: string, form: FormData) {
  const path = `/send/${familyId}`;
  const found = await findParent(familyId, await requireAddress(path));
  if (!found) notFound();

  const text = String(form.get('text') ?? '').trim();
  // With nothing chosen, browsers still send one empty file.
  const files = form.getAll('pictures').filter((file) => file instanceof File && file.size > 0);
  if (!text && files.length === 0) redirect(`${path}?problem=empty`);
  if (text.length > 5000 || files.length > maxPictures) redirect(`${path}?problem=too_much`);

  const pictures = await Promise.all(
    (files as File[]).map(async (file) => Buffer.from(await file.arrayBuffer())),
  );
  const { caseId, problem } = await sendMessage(found.parent, text, pictures);
  redirect(caseId ? `${path}/${caseId}` : `${path}?problem=${problem}`);
}
