import type { Metadata } from 'next';
import Link from 'next/link';
import { latestRun } from '@/server/demo';
import { currentSignIn, loginUrl } from '@/server/sign-in';
import { button } from '../../button';
import { Forwarded } from '../../forwarded';
import { replyLooks } from '../../looks';
import { Refresh } from '../../refresh';
import { Clock } from '../../time';
import { Timeline } from '../../timeline';
import { Page, Problem, SignOut, UsePasskey, WidePage } from '../../ui';
import { Phone, PhoneTitle } from '../phone';
import { Messages } from './messages';

export const metadata: Metadata = { title: 'Try it · Ask Twice' };

const problems: Record<string, string> = {
  length: 'Write a message first, up to 2,000 characters.',
  too_often: 'That’s 20 messages today, which is as many as the demo takes. Come back tomorrow.',
  no_inboxes: 'The demo can’t send email right now. Please try again later.',
};

type Props = { searchParams: Promise<{ problem?: string }> };

export default async function DemoPage({ searchParams }: Props) {
  const { problem = '' } = await searchParams;
  const signIn = await currentSignIn();
  if (!signIn) return <Welcome />;
  if (!signIn.passkeyId) return <UsePasskey returnTo="/demo/live" />;

  const run = await latestRun(signIn);
  return (
    <WidePage
      title="You’re Rohan. Sunita is your mother."
      intro={
        <p>
          Sunita is made up. The rest is real: our model reads the message, we email you at{' '}
          <span className="text-ink wrap-anywhere">{signIn.email}</span>, and only your passkey can
          answer.
        </p>
      }
    >
      {run?.waiting && <Refresh />}
      {problems[problem] && (
        <div className="mt-6">
          <Problem>{problems[problem]}</Problem>
        </div>
      )}
      {run && <Run run={run} />}

      <Messages
        title={run ? 'Send another message as Sunita' : 'Send a message as Sunita'}
        last={run?.found.parent.locale ?? 'en'}
      />
      <SignOut />
    </WidePage>
  );
}

function Welcome() {
  return (
    <Page
      title="Be Rohan, with your own passkey"
      intro={
        <p>
          The real thing with a made-up family: our model reads the message, you get the email, and
          only your passkey can answer.
        </p>
      }
    >
      <ol className="border-ink border-t-2 *:grid *:grid-cols-[2.25rem_minmax(0,1fr)] *:border-line *:border-b *:py-4">
        {[
          'Sign in with your email and make a passkey, as Sunita’s real son would.',
          'Pick a scam and send it as Sunita. She’s told right away not to pay.',
          'You get an email asking if it was you. Answer with your passkey, and see what Sunita is told.',
        ].map((step, i) => (
          <li key={step}>
            <b className="font-semibold tabular-nums">{i + 1}</b>
            {step}
          </li>
        ))}
      </ol>
      <p className="mt-7 flex flex-wrap gap-2.5">
        <a href={loginUrl('/demo/live')} className={button.main}>
          Start as Rohan
        </a>
        <Link href="/demo" className={button.outline}>
          Watch it without an account
        </Link>
      </p>
      <p className="mt-5 text-base text-muted">
        It takes about two minutes. We use your address only to sign you in and to send you Rohan’s
        emails, and we delete the family after a day.
      </p>
    </Page>
  );
}

type RunProps = { run: NonNullable<Awaited<ReturnType<typeof latestRun>>> };

function Run({ run }: RunProps) {
  const { found, message, email, spokenTo, reply, inEnglish, template } = run;
  const { id, familyId, createdAt } = found.case;
  return (
    <div className="mt-8 grid justify-items-center gap-x-10 gap-y-9 md:grid-cols-2 board:grid-cols-[auto_minmax(0,1fr)_auto]">
      <section>
        <h2 className="mb-2.5 text-center font-semibold">Sunita’s phone</h2>
        <Phone
          owner="Sunita"
          fits
          time={<Clock at={createdAt} />}
          look={replyLooks[spokenTo ? 'spoken_to' : template]}
        >
          <div aria-live="polite">
            {spokenTo ? (
              <PhoneTitle>You called her and sorted it out</PhoneTitle>
            ) : (
              <>
                <div lang={found.parent.locale}>
                  <PhoneTitle>{reply.subject}</PhoneTitle>
                  <p className="mt-3 wrap-anywhere">{reply.text}</p>
                </div>
                {found.parent.locale !== 'en' && (
                  <p className="mt-4 text-sm wrap-anywhere">
                    {inEnglish.subject}. {inEnglish.text}
                  </p>
                )}
              </>
            )}
          </div>
        </Phone>
      </section>
      <section className="w-full max-w-xl max-board:order-last md:max-board:col-span-2">
        <h2 className="subtitle mb-3">What she sent us</h2>
        <Forwarded parent="Sunita" message={message} path={`/family/${familyId}/cases/${id}`} />
        <h2 className="subtitle mt-9 mb-3">What happened</h2>
        <div className="text-base">
          <Timeline entries={run.entries} />
        </div>
      </section>
      <section>
        <h2 className="mb-2.5 text-center font-semibold">Your phone, as Rohan</h2>
        <Phone owner="Rohan" fits time={<Clock at={email?.sentAt ?? createdAt} />} look="wallpaper">
          <Inbox email={email} settled={!run.waiting} />
        </Phone>
      </section>
    </div>
  );
}

type InboxProps = { email: RunProps['run']['email']; settled: boolean };

function Inbox({ email, settled }: InboxProps) {
  if (!email) {
    return (
      <p className="mt-10 text-center">
        {settled
          ? 'Nothing. There was no need to ask you.'
          : 'Nothing yet. We’re reading the message, which takes about 30 seconds.'}
      </p>
    );
  }
  return (
    <div className="-mx-2 mt-8 max-md:mt-2 motion-safe:animate-arrive rounded-2xl bg-[#faf8f2] p-4 text-base shadow-lg">
      <p className="text-muted text-sm">New email from Ask Twice</p>
      <p className="mt-1 font-semibold text-lg leading-snug">{email.subject}</p>
      {settled || email.answered ? (
        <p className="mt-2 text-muted">You’ve dealt with this.</p>
      ) : (
        <>
          <a href={email.url} className={`${button.main} mt-4 w-full`}>
            Open it
          </a>
          <p className="mt-3 text-muted text-sm">
            {email.mailed && 'It’s in your real inbox too, or in the spam folder.'}
            {email.pageOnly && 'We only send the first few for real, so you won’t find this one.'}
          </p>
        </>
      )}
    </div>
  );
}
