import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { findGuardian } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { UsePasskey } from '../../../ui';

export const metadata: Metadata = { title: 'Card · Ask Twice' };

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/family/${id}/card`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const found = await findGuardian(id, signIn);
  if (!found) notFound();

  const address = <strong className="block break-all text-2xl">{found.family.inboxAddress}</strong>;
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 print:py-0">
      <p className="mb-8 text-muted print:hidden">
        Print this page (Ctrl+P or ⌘P) and put it where {found.family.name} will see it.
      </p>
      <Side lang="hi" title="कोई पैसे मांग रहा है?">
        <li>अभी पैसे मत भेजिए और कोई कोड मत बताइए।</li>
        <li>संदेश या उसका स्क्रीनशॉट यहां भेजिए: {address}</li>
        <li>हमारे जवाब का इंतज़ार कीजिए। 20 मिनट के अंदर आएगा।</li>
      </Side>
      <Side lang="en" title="Is someone asking you for money?">
        <li>Don’t pay yet, and don’t share any code.</li>
        <li>Send the message, or a screenshot of it, to {address}</li>
        <li>Wait for our reply. It comes within 20 minutes.</li>
      </Side>
    </main>
  );
}

function Side({ lang, title, children }: { lang: string; title: string; children: ReactNode }) {
  return (
    <section lang={lang} className="mb-8 break-inside-avoid rounded-lg border-2 border-ink p-6">
      <h1 className="font-extrabold text-3xl">{title}</h1>
      <ol className="mt-4 list-decimal space-y-3 pl-7 text-xl">{children}</ol>
    </section>
  );
}
