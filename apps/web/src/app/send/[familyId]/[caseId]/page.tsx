import type { ReplyTemplate } from '@ask-twice/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findMessage, findParent } from '@/server/parents';
import { requireAddress } from '@/server/sign-in';
import { Refresh } from '../../../refresh';
import { Time } from '../../../ui';
import { pageText } from '../../text';

export const metadata: Metadata = { title: 'Our answer · Ask Twice' };

const wait = 'bg-hold';
const stop = 'bg-stop text-white';
// No green. We never tell anyone that a payment is safe.
const plain = 'border-2 border-ink';
const looks: Record<ReplyTemplate, string> = {
  pause: wait,
  resend: wait,
  denied: stop,
  scam: stop,
  unverified: stop,
  confirmed: plain,
  nothing_asked: plain,
};

type Props = { params: Promise<{ familyId: string; caseId: string }> };

export default async function AnswerPage({ params }: Props) {
  const { familyId, caseId } = await params;
  const back = `/send/${familyId}`;
  const found = await findParent(familyId, await requireAddress(`${back}/${caseId}`));
  const message = found && (await findMessage(found.parent, caseId));
  if (!message) notFound();

  const { locale } = found.parent;
  const text = pageText[locale];
  const { template, sentAt, spokenTo, waiting } = message;
  const reply = spokenTo ? text.spokenTo(spokenTo) : message.reply;
  return (
    <main lang={locale} className="mx-auto max-w-xl px-5 py-10">
      {waiting && <Refresh />}
      <p className="font-extrabold">Ask Twice</p>
      <section
        aria-live="polite"
        className={`mt-8 rounded-lg px-5 py-6 ${spokenTo ? plain : looks[template]}`}
      >
        <h1 className="font-extrabold text-3xl leading-tight">{reply.subject}</h1>
        <p className="wrap-anywhere mt-4 text-xl">{reply.text}</p>
      </section>
      {waiting && <p className="mt-4 text-muted">{text.updates}</p>}
      <p className="mt-4">
        <Time at={sentAt} />
      </p>
      <p className="mt-6">
        <Link href={back} className="font-semibold underline">
          {text.another}
        </Link>
      </p>
    </main>
  );
}
