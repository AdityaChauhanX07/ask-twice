import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { casesShown, isUnsettled, latestCases, unknownSenders } from '@/server/cases';
import { currentMembers, findGuardian } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { statusOf, summaryOf } from '@/server/timeline';
import { Refresh } from '../../refresh';
import { Page, SignOut, Time, UsePasskey } from '../../ui';
import { Status } from './status';

export const metadata: Metadata = { title: 'Your family · Ask Twice' };

export default async function FamilyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const path = `/family/${id}`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const found = await findGuardian(id, signIn);
  if (!found) notFound();

  const { family } = found;
  const [cases, members, strangers] = await Promise.all([
    latestCases(id),
    currentMembers(id),
    unknownSenders(id),
  ]);
  const unreached = members.filter(({ role, status }) => role === 'parent' && status === 'invited');
  return (
    <Page title={`${family.name}’s Ask Twice`}>
      {cases.some((row) => isUnsettled(row.case)) && <Refresh />}
      <p>
        Messages go to <strong className="break-all">{family.inboxAddress}</strong>
      </p>
      <p className="mt-2">
        <Link href={`${path}/people`} className="underline">
          People and settings
        </Link>
      </p>
      {unreached.map((parent) => (
        <p key={parent.id} className="mt-4 rounded-lg border border-line px-4 py-3">
          {parent.name} hasn’t opened our email at{' '}
          <span className="wrap-anywhere">{parent.email}</span> yet. If it went to spam, our replies
          will too.
        </p>
      ))}

      <h2 className="mt-10 font-extrabold text-xl">Forwarded messages</h2>
      {cases.length === 0 && (
        <p className="mt-2 text-muted">
          Nothing yet. Try it together: have {family.name} forward any message to the address above.
        </p>
      )}
      <ul className="mt-3 divide-y divide-line border-line border-y empty:hidden">
        {cases.map((row) => (
          <li key={row.case.id}>
            <Link href={`${path}/cases/${row.case.id}`} className="block py-3 hover:underline">
              <Status state={row.case.state}>{statusOf(row)}</Status>
              <span className="mt-1 block font-semibold">{summaryOf(row)}</span>
              <span className="block text-base text-muted">
                {row.parent.name}, <Time at={row.message.receivedAt} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {cases.length === casesShown && (
        <p className="mt-2 text-base text-muted">These are the latest {casesShown}.</p>
      )}

      {strangers.length > 0 && (
        <section className="mt-10">
          <h2 className="font-extrabold text-xl">Mail from addresses we don’t know</h2>
          <p className="text-base text-muted">
            We didn’t answer. If one of these is {family.name}’s other address, add it under People.
          </p>
          <ul className="mt-3 divide-y divide-line border-line border-y">
            {strangers.map(({ email, times, last }) => (
              <li key={email} className="py-3">
                <span className="break-all">{email}</span>
                <span className="block text-base text-muted">
                  {times > 1 && `${times} times, last on `}
                  {last && <Time at={last} />}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SignOut />
    </Page>
  );
}
