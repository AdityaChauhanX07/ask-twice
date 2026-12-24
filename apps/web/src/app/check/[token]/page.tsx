import { rupees } from '@ask-twice/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { type CheckAnswer, findCheck, isOpen } from '@/server/checks';
import { originalMessage } from '@/server/message';
import { requireSignIn } from '@/server/sign-in';
import { Forwarded } from '../../forwarded';
import { Page, UsePasskey } from '../../ui';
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
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const found = await findCheck(token, signIn);
  if (!found) notFound();

  const { check, parent, claimed, inDemo } = found;
  const claim = found.case;
  const isThem = claimed.id === check.memberId;
  if (check.answer) {
    return <Answered answer={check.answer} parent={parent.name} inDemo={inDemo} />;
  }
  if (check.expiresAt < new Date() || !isOpen(claim)) {
    return (
      <Page title="This check has closed">
        <p>
          The time to answer has passed. Please call {parent.name} yourself: they were asked not to
          pay until they have spoken to you.
        </p>
      </Page>
    );
  }

  const amount = claim.amountPaise === null ? null : rupees(claim.amountPaise);
  return (
    <Page title={`Did ${isThem ? 'you' : claimed.name} send this to ${parent.name}?`}>
      <p>
        {parent.name} got this message. It says it’s from {isThem ? 'you' : claimed.name}.
        {!isThem && ` We haven’t been able to confirm it with ${claimed.name}.`}
      </p>
      <Forwarded parent={parent.name} message={await originalMessage(found.message)} path={path} />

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
    </Page>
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

function Answered({
  answer,
  parent,
  inDemo,
}: {
  answer: CheckAnswer;
  parent: string;
  inDemo: boolean;
}) {
  const [title, next] = {
    yes: ['You said yes', `We’re telling ${parent} that you confirmed it.`],
    no: ['You said no', `We’re telling ${parent} not to pay and not to reply to that number.`],
    not_sure: ['You weren’t sure', `Please call ${parent} now, before they pay anyone.`],
  }[answer] as [string, string];
  return (
    <Page title={title}>
      <p>{next}</p>
      {inDemo && (
        <Link href="/demo/live" className="mt-6 inline-block font-semibold underline">
          See what {parent} is told
        </Link>
      )}
    </Page>
  );
}
