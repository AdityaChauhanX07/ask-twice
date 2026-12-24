import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { casesShown, historyOf, isUnsettled, latestCases, unknownSenders } from '@/server/cases';
import { currentMembers, findGuardian, type Member } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { reasons } from '@/server/timeline';
import { FamilyMenu } from '../../frame';
import { Refresh } from '../../refresh';
import { relationshipNames } from '../../relationships';
import { Clock, Day } from '../../time';
import { SignOut, UsePasskey, WidePage } from '../../ui';
import { Details } from './details';
import { CallLog } from './log';
import { OnHold } from './on-hold';

export const metadata: Metadata = { title: 'Your family · Ask Twice' };

export default async function FamilyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/family/${id}`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const found = await findGuardian(id, signIn);
  if (!found) notFound();

  const { family, guardian } = found;
  const [cases, members, strangers] = await Promise.all([
    latestCases(id),
    currentMembers(id),
    unknownSenders(id),
  ]);
  const onHold = cases.find((row) => row.case.state === 'guardian_review');
  const history = onHold && (await historyOf(onHold));
  const asking = cases.some(({ case: { state } }) => state === 'reading' || state === 'checking');
  const rest = cases.filter((row) => row !== onHold);
  const parents = members.filter(({ role }) => role === 'parent');
  return (
    <WidePage
      title={
        onHold
          ? `${onHold.parent.name} is on hold.`
          : asking
            ? 'We’re asking your family.'
            : 'Nobody’s on hold.'
      }
      intro={
        onHold ? (
          <p>
            {history?.reason && reasons[history.reason]} We’ve told {onHold.parent.name} not to pay
            or share anything until you’ve spoken.
          </p>
        ) : (
          <p>If a message needs you, we’ll email you and it will be at the top of this page.</p>
        )
      }
      menu={<FamilyMenu id={id} />}
    >
      {cases.some((row) => isUnsettled(row.case)) && <Refresh />}
      {onHold && history && (
        <section className="mt-7 rounded-2xl bg-hold p-4 md:p-6.5">
          <OnHold found={onHold} />
          <div className="mt-7 border-ink border-t-2 pt-5">
            <Details found={onHold} history={history} />
          </div>
        </section>
      )}

      <div className="mt-11 grid gap-x-16 gap-y-12 board:grid-cols-[minmax(0,1fr)_15.5rem]">
        <section>
          <h2 className="subtitle mb-3.5">{onHold ? 'Other calls' : 'Calls'}</h2>
          {rest.length > 0 && <CallLog familyId={id} rows={rest} />}
          {cases.length === 0 && (
            <p>
              None yet. Try it together: have {family.name} forward any message to{' '}
              <b className="font-semibold wrap-anywhere">{family.inboxAddress}</b>.
            </p>
          )}
          <p className="mt-4 text-base text-muted">
            {cases.length === casesShown && `These are the latest ${casesShown}. `}
            We only see what {family.name} sends us, never the rest of their messages.
          </p>
          {strangers.length > 0 && (
            <div className="mt-10">
              <h2 className="subtitle">Mail from addresses we don’t know</h2>
              <p className="mt-1 mb-3.5 text-base text-muted">
                We didn’t answer. If one of these is {family.name}’s other address, add it under{' '}
                <Link href={`${path}/people`} className="underline underline-offset-4">
                  People
                </Link>
                .
              </p>
              <ul className="border-ink border-t-2">
                {strangers.map(({ email, times, last }) => (
                  <li
                    key={email}
                    className="flex flex-wrap justify-between gap-x-6 border-line border-b py-3"
                  >
                    <span className="wrap-anywhere">{email}</span>
                    {last && (
                      <span className="text-base text-muted">
                        {times > 1 && `${times} times, last `}
                        <Day at={last} short /> <Clock at={last} />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <aside>
          <h2 className="subtitle mb-3">Who we can ask</h2>
          <ul className="grid gap-2.5 sm:max-board:grid-cols-3">
            {members
              .filter(({ role }) => role === 'contact')
              .map((contact) => (
                <NamePlate
                  key={contact.id}
                  contact={contact}
                  isYou={contact.email === guardian.email}
                />
              ))}
          </ul>
          <h2 className="subtitle mt-9 mb-2">{family.name} sends messages to</h2>
          <p className="wrap-anywhere">{family.inboxAddress}</p>
          {parents
            .filter(({ status }) => status === 'invited')
            .map(({ id: parentId, name, email }) => (
              <p key={parentId} className="mt-3 rounded-lg bg-hold px-4 py-3 text-base">
                {name} hasn’t opened our email at <span className="wrap-anywhere">{email}</span>{' '}
                yet. If it went to spam, our replies will too.
              </p>
            ))}
          <SignOut />
        </aside>
      </div>
    </WidePage>
  );
}

/** Like the plates on the board. Names stay in pencil until that person has joined. */
function NamePlate({ contact, isYou }: { contact: Member; isYou: boolean }) {
  const { name, relationship, status } = contact;
  const about = relationship ? relationshipNames[relationship].toLowerCase() : '';
  const hasJoined = status === 'active';
  return (
    <li
      className={`rounded-md border-[5px] border-ink bg-paper px-3 pt-2 pb-2.5 text-base leading-snug ${hasJoined ? 'text-muted' : 'text-[#6f6959]'}`}
    >
      <b
        className={`block font-semibold text-xl tracking-tight ${hasJoined ? 'text-ink' : 'text-[#6f6959]'}`}
      >
        {name}
      </b>
      {about}
      {isYou && ', you'}
      {!hasJoined && ', hasn’t joined yet'}
    </li>
  );
}
