import { showMoney } from '@ask-twice/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { type CheckAnswer, findCheck, isOpen } from '@/server/checks';
import { originalMessage } from '@/server/message';
import { requireSignIn } from '@/server/sign-in';
import { button } from '../../button';
import { Forwarded } from '../../forwarded';
import type { Look } from '../../looks';
import { Screen, ScreenTitle } from '../../screen';
import { Page, UsePasskey } from '../../ui';
import { answer } from './actions';

// The address of this page is a secret. Our Referrer-Policy keeps it from other sites. A stricter one
// here would hide the form's origin too, and Next.js refuses an answer sent before its scripts load.
export const metadata: Metadata = {
  title: 'Did you send this? · Ask Twice',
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
      <Screen look="hold">
        <ScreenTitle>This check has closed. Please call {parent.name}.</ScreenTitle>
        <p className="mt-5 text-xl">
          The time to answer has passed. They were asked not to pay until they have spoken to you.
        </p>
      </Screen>
    );
  }

  const { amount, currency, destination } = claim;
  const sender = isThem ? 'you' : claimed.name;
  return (
    <Page
      title={`Did ${sender} send this to ${parent.name}?`}
      intro={
        isThem
          ? `${parent.name} is waiting for your answer, and has been told not to pay until then.`
          : `It says it’s from ${sender}, but we haven’t been able to confirm that with them.`
      }
      menu={null}
    >
      <div className="rounded-2xl bg-paper px-5 py-4.5">
        <Forwarded
          parent={parent.name}
          message={await originalMessage(found.message)}
          path={path}
        />
      </div>

      {(amount !== null || destination) && (
        <>
          <dl className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5">
            {amount !== null && (
              <>
                <dt className="text-muted">Amount</dt>
                <dd className="font-semibold">{showMoney({ amount, currency })}</dd>
              </>
            )}
            {destination && (
              <>
                <dt className="text-muted">To</dt>
                <dd className="font-semibold wrap-anywhere">{destination}</dd>
              </>
            )}
          </dl>
          <p className="mt-2 text-base text-muted">
            That’s how we read it. If the message says something else, choose “I’m not sure”.
          </p>
        </>
      )}

      <form action={answer.bind(null, token)} className="mt-8 grid max-w-md gap-3">
        <AnswerButton answer="no" look="main">
          {isThem ? 'No, I didn’t send this' : `No, ${claimed.name} didn’t send this`}
        </AnswerButton>
        {isThem && (
          <AnswerButton answer="yes" look="outline">
            Yes, I sent exactly this
          </AnswerButton>
        )}
        <AnswerButton answer="not_sure" look="link">
          I’m not sure
        </AnswerButton>
      </form>
      {!isThem && (
        <p className="mt-4 text-muted">
          Only {claimed.name} can say yes. If you can reach them, ask them to open the link we
          emailed them.
        </p>
      )}
    </Page>
  );
}

type AnswerButtonProps = { answer: CheckAnswer; look: keyof typeof button; children: string };

function AnswerButton({ answer, look, children }: AnswerButtonProps) {
  return (
    <button
      type="submit"
      name="answer"
      value={answer}
      className={`${button[look]} ${look === 'link' ? 'justify-self-center' : 'min-h-14'}`}
    >
      {children}
    </button>
  );
}

type AnsweredProps = { answer: CheckAnswer; parent: string; inDemo: boolean };

function Answered({ answer, parent, inDemo }: AnsweredProps) {
  const { look, title, next } = {
    yes: {
      look: 'plain',
      title: 'You said yes.',
      next: `We’re telling ${parent} that you confirmed it.`,
    },
    no: {
      look: 'stop',
      title: 'You said no.',
      next: `We’re telling ${parent} not to pay and not to reply to that number.`,
    },
    not_sure: {
      look: 'hold',
      title: `Please call ${parent} now.`,
      next: 'You weren’t sure, so talk to them before they pay anyone.',
    },
  }[answer] as { look: Look; title: string; next: string };
  return (
    <Screen look={look}>
      <ScreenTitle>{title}</ScreenTitle>
      <p className="mt-5 text-xl">{next}</p>
      {inDemo && (
        <p className="mt-6">
          <Link href="/demo/live" className={button.link}>
            See what {parent} is told
          </Link>
        </p>
      )}
    </Screen>
  );
}
