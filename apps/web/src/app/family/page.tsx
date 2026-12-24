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
      <ul className="border-ink border-t-2">
        {families.map(({ id, name, address }) => (
          <li key={id} className="border-line border-b py-3.5">
            <Link href={`/family/${id}`} className="font-semibold text-xl hover:underline">
              {name}
            </Link>
            <p className="text-base text-muted wrap-anywhere">{address}</p>
          </li>
        ))}
      </ul>
      <SignOut />
    </Page>
  );
}
