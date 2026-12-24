import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { familiesWithParent } from '@/server/parents';
import { requireAddress } from '@/server/sign-in';
import { Page, SignOut } from '../ui';

export const metadata: Metadata = { title: 'Send us a message · Ask Twice' };

/** Finds the right family for a parent who comes here without the link we emailed them. */
export default async function SendPage() {
  const email = await requireAddress('/send');
  const families = await familiesWithParent(email);
  const [only, another] = families;
  if (only && !another) redirect(`/send/${only.id}`);
  if (only) {
    return (
      <Page title="आपकी मदद कौन करता है? Who helps you with this?" menu={null}>
        <ul className="border-ink border-t-2">
          {families.map(({ id, guardian }) => (
            <li key={id} className="border-line border-b">
              <Link
                href={`/send/${id}`}
                className="block py-4 font-semibold text-xl hover:underline"
              >
                {guardian}
              </Link>
            </li>
          ))}
        </ul>
        <SignOut />
      </Page>
    );
  }
  return (
    <Page title="हम यह पता नहीं पहचानते. We don’t know this address." menu={null}>
      <p className="break-all font-semibold">{email}</p>
      <p lang="hi" className="mt-4">
        अगर किसी ने आपके लिए Ask Twice शुरू किया है, तो पहले हमारे ईमेल में दिया लिंक खोलिए। ईमेल न मिले, तो उनसे
        यह पता जोड़ने को कहिए।
      </p>
      <p className="mt-4">
        If someone set up Ask Twice for you, open the link in our email first. If you didn’t get
        one, ask them to add this address.
      </p>
      <SignOut />
    </Page>
  );
}
