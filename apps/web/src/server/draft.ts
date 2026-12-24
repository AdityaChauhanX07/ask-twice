import { cookies } from 'next/headers';
import { type NewFamily, newFamily } from './forms';

const name = 'new_family';
const minutes = 30;

/** Keeps what someone filled in while they sign in, in their own browser and nowhere else. */
export async function saveDraft(family: NewFamily) {
  const jar = await cookies();
  jar.set(name, JSON.stringify(family), {
    path: '/family/new',
    maxAge: minutes * 60,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}

export async function readDraft(): Promise<NewFamily | null> {
  const saved = (await cookies()).get(name)?.value;
  if (!saved) return null;
  try {
    return newFamily.parse(JSON.parse(saved));
  } catch {
    // Saved by an older version of the form.
    return null;
  }
}

export async function dropDraft() {
  (await cookies()).delete({ name, path: '/family/new' });
}
