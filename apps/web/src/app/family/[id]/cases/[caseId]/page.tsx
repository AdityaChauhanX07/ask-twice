import type { ReviewReason } from '@ask-twice/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { claimedIdentity, contactsToAsk, findCase, historyOf, isUnsettled } from '@/server/cases';
import { findGuardian } from '@/server/families';
import { originalMessage } from '@/server/message';
import { requireSignIn } from '@/server/sign-in';
import { reasons, statusOf, summaryOf } from '@/server/timeline';
import { Forwarded } from '../../../../forwarded';
import { Refresh } from '../../../../refresh';
import { Submit } from '../../../../submit';
import { control, Page, Problem, Time, UsePasskey } from '../../../../ui';
import { Status } from '../../status';
import { decide } from './actions';

export const metadata: Metadata = { title: 'Forwarded message · Ask Twice' };

type Props = { params: Promise<{ id: string; caseId: string }> };
type Case = NonNullable<Awaited<ReturnType<typeof findCase>>>;

export default async function CasePage({ params }: Props) {
  const { id, caseId } = await params;
  const path = `/family/${id}/cases/${caseId}`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const guardian = await findGuardian(id, signIn);
  const found = guardian && (await findCase(id, caseId));
  if (!found) notFound();

  const [message, history] = await Promise.all([originalMessage(found.message), historyOf(found)]);
  const { state } = found.case;
  return (
    <Page
      title={summaryOf(found)}
      back={{ href: `/family/${id}`, label: `${guardian.family.name}’s Ask Twice` }}
    >
      {isUnsettled(found.case) && <Refresh />}
      <Status state={state}>{statusOf(found)}</Status>
      {state === 'guardian_review' ? (
        <Review familyId={id} found={found} reason={history.reason} />
      ) : (
        isUnsettled(found.case) && (
          <form action={decide.bind(null, id, caseId)} className="mt-4">
            <input type="hidden" name="decision" value="scam" />
            <Submit look="quiet">I know it’s a scam. Tell {found.parent.name} not to pay</Submit>
          </form>
        )
      )}
      <Forwarded parent={found.parent.name} message={message} path={path} />
      <WhatWeRead found={found} />

      <h2 className="mt-10 font-extrabold text-xl">What happened</h2>
      <ol className="mt-3 border-line border-l-2 pl-4">
        {history.entries.map(({ id: entry, at, text }) => (
          <li key={entry} className="pb-4">
            <Time at={at} />
            <p>{text}</p>
          </li>
        ))}
      </ol>
      {history.intact ? (
        <p className="text-base text-muted">
          These are Indian times. Every entry carries a fingerprint of the one before it, and they
          all match.
        </p>
      ) : (
        <Problem>An entry in this family’s log was changed after it was written.</Problem>
      )}
    </Page>
  );
}

async function Review({
  familyId,
  found,
  reason,
}: {
  familyId: string;
  found: Case;
  reason: ReviewReason | null;
}) {
  const contacts = await contactsToAsk(familyId);
  const { parent } = found;
  const act = decide.bind(null, familyId, found.case.id);
  return (
    <section className="mt-4 rounded-lg border-2 border-hold p-4">
      <p>
        {reason && reasons[reason]} We’ve told {parent.name} not to pay yet. Call them, look at the
        message together, and then choose:
      </p>
      <form action={act} className="mt-4">
        <input type="hidden" name="decision" value="scam" />
        <Submit>It’s a scam. Tell {parent.name} not to pay</Submit>
      </form>
      {contacts.length > 0 && (
        <form action={act} className="mt-6">
          <input type="hidden" name="decision" value="ask" />
          <label className="block font-semibold">
            It says it’s from someone we can ask
            <select name="contact" className={control}>
              {contacts.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-2">
            <Submit look="quiet">Ask them</Submit>
          </div>
        </form>
      )}
      <form action={act} className="mt-6">
        <input type="hidden" name="decision" value="close" />
        <Submit look="quiet">We’ve sorted it out on the phone. Close this</Submit>
      </form>
    </section>
  );
}

const warnings: Record<string, string> = {
  new_number: 'says it’s a new number',
  urgency: 'is in a hurry',
  secrecy: 'wants it kept secret',
  emotional_pressure: 'plays on feelings',
  instructions_to_ai: 'gives our software instructions',
};

async function WhatWeRead({ found }: { found: Case }) {
  const from = await claimedIdentity(found.message.id);
  if (!from) return null;
  const { destination, flags } = found.case;
  const relationship = from.relationship === 'unknown' ? null : from.relationship.replace('_', ' ');
  const signs = flags.flatMap((flag) => warnings[flag] ?? []);
  return (
    <section className="mt-6 text-base">
      <h2 className="font-semibold">What our model read. It can be wrong.</h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted">From</dt>
        <dd className="wrap-anywhere">
          {[from.name, relationship].filter(Boolean).join(', ') || 'Doesn’t say'}
        </dd>
        {destination && (
          <>
            <dt className="text-muted">Pay to</dt>
            <dd className="wrap-anywhere">{destination}</dd>
          </>
        )}
        {signs.length > 0 && (
          <>
            <dt className="text-muted">Signs</dt>
            <dd>It {new Intl.ListFormat('en').format(signs)}.</dd>
          </>
        )}
      </dl>
    </section>
  );
}
