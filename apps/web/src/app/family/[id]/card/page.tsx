import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { currentMembers, findGuardian } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { FamilyMenu, Mark } from '../../../frame';
import { UsePasskey, WidePage } from '../../../ui';

export const metadata: Metadata = { title: 'Fridge card · Ask Twice' };

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/family/${id}/card`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const found = await findGuardian(id, signIn);
  if (!found) notFound();

  const { name, inboxAddress } = found.family;
  const people = await currentMembers(id);
  const inHindi = people.some(({ role, locale }) => role === 'parent' && locale === 'hi');
  const address = (
    <b className="mt-1 block font-bold text-xl leading-tight wrap-anywhere md:text-[1.45rem] print:text-[1.45rem]">
      {inboxAddress}
    </b>
  );
  return (
    <WidePage
      title="For the fridge"
      printsTitle={false}
      menu={<FamilyMenu id={id} />}
      intro={`Print this page and put it where ${name} will see it. On a computer that’s Ctrl+P or ⌘P.`}
    >
      <div
        className={`mt-7 grid gap-x-12 gap-y-8 rounded-2xl border-2 border-hold bg-hold p-5 md:p-9 print:mt-0 print:max-w-none print:border-ink print:p-8 ${inHindi ? 'max-w-5xl md:grid-cols-2 print:portrait:grid-cols-1 print:landscape:grid-cols-2' : 'max-w-2xl'}`}
      >
        {inHindi && (
          <Side lang="hi" title="कोई पैसे मांग रहा है?">
            <li>अभी पैसे मत भेजिए और कोई कोड मत बताइए।</li>
            <li>संदेश या उसका स्क्रीनशॉट यहां भेजिए: {address}</li>
            <li>हमारे जवाब का इंतज़ार कीजिए। 20 मिनट के अंदर आएगा।</li>
          </Side>
        )}
        <Side lang="en" title="Is someone asking you for money?">
          <li>Don’t pay yet, and don’t share any code.</li>
          <li>Send the message, or a screenshot of it, to {address}</li>
          <li>Wait for our reply. It comes within 20 minutes.</li>
        </Side>
        <p className="flex items-center gap-2.5 font-semibold text-lg md:-col-end-1 md:col-start-1 print:portrait:-col-end-1">
          <Mark /> Ask Twice
        </p>
      </div>
    </WidePage>
  );
}

function Side({ lang, title, children }: { lang: string; title: string; children: ReactNode }) {
  return (
    <section lang={lang}>
      <h2 className="text-balance font-semibold text-3xl leading-[1.12] tracking-tight lang-hi:font-bold lang-hi:leading-snug lang-hi:tracking-normal">
        {title}
      </h2>
      <ol className="mt-5 list-decimal space-y-3 pl-6 text-xl leading-snug lang-hi:leading-normal">
        {children}
      </ol>
    </section>
  );
}
