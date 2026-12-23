import { rupees } from '@ask-twice/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { type CheckAnswer, findCheck, isOpen, originalMessage } from '@/server/checks';
import { loginUrl, requireSignIn } from '@/server/sign-in';
import { answer } from './actions';

// The address of this page is a secret, so it must not leak through links or search engines.
export const metadata: Metadata = {
  title: 'Did you send this? · Ask Twice',
  referrer: 'no-referrer',
  robots: { index: false },
};

export default async function CheckPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const path = `/check/${token}`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) {
    return (
      <Shell title="Please use your passkey">
        <p>
          We couldn’t tell that you signed in with your passkey. A code from your email isn’t
          enough, because anyone who can read your email could use it.
        </p>
        <a href={loginUrl(path)} className="mt-6 inline-block font-semibold underline">
          Sign in again with your passkey
        </a>
      </Shell>
    );
  }

  const found = await findCheck(token, signIn);
  if (!found) notFound();

  const { check, parent, claimed } = found;
  const claim = found.case;
  const isThem = claimed.id === check.memberId;
  if (check.answer) return <Answered answer={check.answer} parent={parent.name} />;
  if (check.expiresAt < new Date() || !isOpen(claim)) {
    return (
      <Shell title="This check has closed">
        <p>
          The time to answer has passed. Please call {parent.name} yourself: they were asked not to
          pay until they have spoken to you.
        </p>
      </Shell>
    );
  }

  const { text, screenshots } = await originalMessage(found);
  const amount = claim.amountPaise === null ? null : rupees(claim.amountPaise);
  return (
    <Shell title={`Did ${isThem ? 'you' : claimed.name} send this to ${parent.name}?`}>
      <p>
        {parent.name} got this message. It says it’s from {isThem ? 'you' : claimed.name}.
        {!isThem && ` We haven’t been able to confirm it with ${claimed.name}.`}
      </p>
      <figure className="mt-6 rounded-lg border border-line p-4">
        <figcaption className="text-base text-muted">What {parent.name} forwarded</figcaption>
        {text && <p className="mt-2 whitespace-pre-wrap break-words">{text}</p>}
        {screenshots.map((position) => (
          <a
            key={position}
            href={`/check/${token}/screenshot/${position}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block max-w-sm"
          >
            {/* biome-ignore lint/performance/noImgElement: private, so it must not be cached */}
            <img
              src={`/check/${token}/screenshot/${position}`}
              alt="The screenshot they forwarded. Opens full size."
              className="w-full rounded border border-line"
            />
          </a>
        ))}
      </figure>

      {(amount || claim.destination) && (
        <p className="mt-6">
          We read this as a request
          {amount && (
            <>
              {' '}
              for <strong>{amount}</strong>
            </>
          )}
          {claim.destination && (
            <>
              {' '}
              to <strong className="wrap-anywhere">{claim.destination}</strong>
            </>
          )}
          . If that isn’t what the message says, choose “I’m not sure”.
        </p>
      )}

      <form action={answer.bind(null, token)} className="mt-8 grid gap-3">
        <AnswerButton answer="no" className="bg-stop text-white">
          {isThem ? 'No, I didn’t send this' : `No, ${claimed.name} didn’t send this`}
        </AnswerButton>
        {isThem && (
          <AnswerButton answer="yes" className="border-2 border-ink">
            Yes, I sent exactly this
          </AnswerButton>
        )}
        <AnswerButton answer="not_sure" className="text-muted underline">
          I’m not sure
        </AnswerButton>
      </form>
      {!isThem && (
        <p className="mt-6 text-muted">
          Only {claimed.name} can say yes. If you can reach them, ask them to open the link we
          emailed them.
        </p>
      )}
    </Shell>
  );
}

function AnswerButton({
  answer,
  className,
  children,
}: {
  answer: CheckAnswer;
  className: string;
  children: string;
}) {
  return (
    <button
      type="submit"
      name="answer"
      value={answer}
      className={`cursor-pointer rounded-lg px-5 py-3 font-semibold ${className}`}
    >
      {children}
    </button>
  );
}

function Answered({ answer, parent }: { answer: CheckAnswer; parent: string }) {
  const [title, next] = {
    yes: ['You said yes', `We’re telling ${parent} that you confirmed it.`],
    no: ['You said no', `We’re telling ${parent} not to pay and not to reply to that number.`],
    not_sure: ['You weren’t sure', `Please call ${parent} now, before they pay anyone.`],
  }[answer] as [string, string];
  return (
    <Shell title={title}>
      <p>{next}</p>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <p className="font-extrabold">Ask Twice</p>
      <h1 className="mt-8 mb-4 font-extrabold text-3xl leading-tight">{title}</h1>
      {children}
    </main>
  );
}
