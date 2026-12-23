import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { familiesOf } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { Page, SignOut, UsePasskey } from '../ui';

export const metadata: Metadata = { title: 'Your family · Ask Twice' };

export default async function FamiliesPage() {
  const signIn = await requireSignIn('/family');
  if (!signIn.passkeyId) return <UsePasskey returnTo="/family" />;

  const families = await familiesOf(signIn);
  const [only] = families;
  if (!only) redirect('/family/new');
  if (families.length === 1) redirect(`/family/${only.id}`);
  return (
    <Page title="Your families">
      <ul className="divide-y divide-line">
        {families.map(({ id, name, address }) => (
          <li key={id} className="py-3">
            <Link href={`/family/${id}`} className="font-semibold underline">
              {name}
            </Link>
            <p className="text-base text-muted">{address}</p>
          </li>
        ))}
      </ul>
      <SignOut />
    </Page>
  );
}
