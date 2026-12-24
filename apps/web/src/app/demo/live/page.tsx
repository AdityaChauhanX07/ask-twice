import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { latestRun } from '@/server/demo';
import { currentSignIn, loginUrl } from '@/server/sign-in';
import { Forwarded } from '../../forwarded';
import { Refresh } from '../../refresh';
import { replyLooks } from '../../send/looks';
import { Submit } from '../../submit';
import { Timeline } from '../../timeline';
import { control, Page, Problem, SignOut, UsePasskey } from '../../ui';
import { sendOwn, sendSample } from './actions';
import { samples } from './samples';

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
    <main className="mx-auto max-w-5xl px-5 py-10">
      {run?.waiting && <Refresh />}
      <p className="font-extrabold">Ask Twice</p>
      <h1 className="mt-8 font-extrabold text-3xl leading-tight">
        You’re Rohan. Sunita is your mother.
      </h1>
      <p className="mt-4 max-w-2xl">
        Sunita is made up. The rest is real: our model reads the message, we email you at{' '}
        <span className="wrap-anywhere">{signIn.email}</span>, and only your passkey can answer.
      </p>
      {problems[problem] && <Problem>{problems[problem]}</Problem>}
      {run && <Run run={run} />}

      <h2 className="mt-12 font-extrabold text-2xl">
        {run ? 'Send another message as Sunita' : 'Send a message as Sunita'}
      </h2>
      <ul className="mt-4 divide-y divide-line border-line border-y">
        {samples.map((sample) => (
          <li key={sample.id} className="grid gap-x-10 gap-y-3 py-5 md:grid-cols-[1fr_auto]">
            <div>
              <h3 className="font-semibold">{sample.title}</h3>
              <p lang={sample.lang} className="mt-1 max-w-2xl">
                {sample.text}
              </p>
              {'meaning' in sample && (
                <p className="mt-1 max-w-2xl text-base text-muted">{sample.meaning}</p>
              )}
              {'picture' in sample && (
                <p className="mt-1 text-base text-muted">Sent as a screenshot.</p>
              )}
            </div>
            <form action={sendSample.bind(null, sample.id)}>
              <Submit label={`Send “${sample.title}”`} busy="Sending…">
                Send it
              </Submit>
            </form>
          </li>
        ))}
      </ul>

      <form action={sendOwn} className="mt-8 grid max-w-2xl gap-4">
        <label className="block font-semibold">
          Or write one yourself
          <textarea name="text" rows={3} maxLength={2000} className={control} />
        </label>
        <div>
          <Submit busy="Sending…">Send it</Submit>
        </div>
      </form>
      <p className="mt-10 max-w-2xl text-base text-muted">
        Everything you send here is deleted after a day.
      </p>
      <SignOut />
    </main>
  );
}

function Welcome() {
  return (
    <Page title="Try it with a made-up family">
      <p>You play Rohan. His mother Sunita has just had a message that says it’s from him.</p>
      <ol className="mt-6 grid list-decimal gap-3 pl-6">
        <li>Sign in with your email and make a passkey, as her real son would.</li>
        <li>Pick a scam and send it as Sunita. She’s told right away not to pay.</li>
        <li>
          You get an email asking if it was you. Answer with your passkey, and see what Sunita is
          told.
        </li>
      </ol>
      <p className="mt-8">
        <a
          href={loginUrl('/demo/live')}
          className="inline-block rounded-lg bg-ink px-5 py-3 font-semibold text-white"
        >
          Start as Rohan
        </a>
      </p>
      <p className="mt-6 text-base text-muted">
        It takes about two minutes. We use your address only to sign you in and to send you Rohan’s
        emails, and we delete the family after a day.
      </p>
    </Page>
  );
}

function Run({ run }: { run: NonNullable<Awaited<ReturnType<typeof latestRun>>> }) {
  const { found, message, email, spokenTo } = run;
  const { id, familyId } = found.case;
  return (
    <div className="mt-10 grid gap-x-10 gap-y-12 md:grid-cols-2">
      <section>
        <h2 className="font-extrabold text-2xl">Sunita’s phone</h2>
        <Forwarded parent="Sunita" message={message} path={`/family/${familyId}/cases/${id}`} />
        <div
          aria-live="polite"
          className={`mt-4 rounded-lg px-5 py-5 ${replyLooks[spokenTo ? 'spoken_to' : run.template]}`}
        >
          {spokenTo ? (
            <p>You called her and sorted it out, so we don’t send her anything more.</p>
          ) : (
            <>
              <div lang="hi">
                <p className="font-extrabold text-2xl leading-tight">{run.replies.hi.subject}</p>
                <p className="wrap-anywhere mt-2">{run.replies.hi.text}</p>
              </div>
              <p className="wrap-anywhere mt-4 text-base">{run.replies.en.text}</p>
            </>
          )}
        </div>
      </section>
      <section>
        <h2 className="font-extrabold text-2xl">Your phone, as Rohan</h2>
        <Inbox email={email} settled={!run.waiting} />
        <h3 className="mt-8 font-semibold">What happened</h3>
        <Timeline entries={run.entries} />
      </section>
    </div>
  );
}

function Inbox({
  email,
  settled,
}: {
  email: NonNullable<Awaited<ReturnType<typeof latestRun>>>['email'];
  settled: boolean;
}) {
  if (!email) {
    return (
      <Card>
        {settled ? (
          <p>Nothing. There was no need to ask you.</p>
        ) : (
          <p>Nothing yet. We’re reading the message, which takes about 30 seconds.</p>
        )}
      </Card>
    );
  }
  return (
    <Card>
      <p className="text-base text-muted">New email from Ask Twice</p>
      <p className="mt-1 font-semibold">{email.subject}</p>
      {settled || email.answered ? (
        <p className="mt-2 text-base text-muted">You’ve dealt with this.</p>
      ) : (
        <>
          <a
            href={email.url}
            className="mt-4 inline-block rounded-lg bg-ink px-5 py-3 font-semibold text-white"
          >
            Open it
          </a>
          <p className="mt-3 text-base text-muted">
            {email.mailed && 'It’s in your real inbox too, or in the spam folder.'}
            {email.pageOnly && 'We only send the first few for real, so you won’t find this one.'}
          </p>
        </>
      )}
    </Card>
  );
}

const Card = ({ children }: { children: ReactNode }) => (
  <div className="mt-6 rounded-lg border border-line p-4">{children}</div>
);
