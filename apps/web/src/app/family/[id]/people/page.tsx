import type { Role } from '@ask-twice/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { currentMembers, findGuardian, isFresh, type Member } from '@/server/families';
import { loginUrl, requireSignIn } from '@/server/sign-in';
import { button } from '../../../button';
import { FamilyMenu } from '../../../frame';
import { relationshipNames } from '../../../relationships';
import { Submit } from '../../../submit';
import { Field, Language, Page, Problem, Relationship, UsePasskey } from '../../../ui';
import { add, deleteEverything, remove, resend } from './actions';

export const metadata: Metadata = { title: 'People · Ask Twice' };

const outcomes: Record<string, string> = {
  created:
    'That’s everyone. We’ve emailed them a link each. Next, print the card and forward a first message together.',
  added: 'Added. We’ve emailed them a link, and told the rest of the family.',
  removed: 'Removed. We’ve told the rest of the family.',
  invited: 'We’ve emailed them a new link. The old one no longer works.',
};

const problems: Record<string, string> = {
  invalid: 'Please check the name and the email address. Names can only have letters.',
  already_added: 'That address is already in this list.',
  full: 'This family has as many people as we allow.',
  last_guardian: 'You’re the only guardian. Add another one before you leave.',
  too_soon: 'We sent them a link a few minutes ago. Ask them to look in their spam folder.',
};

const sections: { role: Role; title: string; about: string; add: string }[] = [
  {
    role: 'parent',
    title: 'Parents',
    about: 'We check messages forwarded from these addresses, and no others.',
    add: 'Add a parent, or another address',
  },
  {
    role: 'contact',
    title: 'People we can ask',
    about:
      'When a message says it’s from one of them, we ask them. If they don’t answer in 10 minutes, we ask the next.',
    add: 'Add someone we can ask',
  },
  {
    role: 'guardian',
    title: 'Guardians',
    about: 'They can change this page, and we ask them to call when we can’t check a message.',
    add: 'Add another guardian',
  },
];

function statusOf({ role, status }: Member) {
  if (role === 'parent') {
    return status === 'active'
      ? 'Our emails reach them'
      : 'Hasn’t opened our email yet. Ask them to look in their spam folder.';
  }
  if (status !== 'active') return 'Invited, hasn’t joined yet';
  return role === 'contact' ? 'Can answer with their passkey' : null;
}

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ outcome?: string }>;
};

export default async function PeoplePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { outcome = '' } = await searchParams;
  const path = `/family/${id}/people`;
  const signIn = await requireSignIn(path);
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  const found = await findGuardian(id, signIn);
  if (!found) notFound();

  const { family } = found;
  const members = await currentMembers(id);
  const canChange = isFresh(signIn);
  const guardians = members.filter(
    ({ role, status }) => role === 'guardian' && status === 'active',
  );
  return (
    <Page
      title="Who’s on the board"
      menu={<FamilyMenu id={id} />}
      intro={
        <>
          <p>
            When a message asks for money, {family.name} forwards it to{' '}
            <b className="inline-block font-semibold text-ink wrap-anywhere">
              {family.inboxAddress}
            </b>
          </p>
          <ul className="mt-7 border-ink border-t-2 text-base text-ink *:border-line *:border-b">
            <li>
              <Link
                href={`/family/${id}/card`}
                className="flex min-h-14 items-center font-semibold hover:underline"
              >
                Print a card for the fridge
              </Link>
            </li>
            <li>
              <Fold title="Send screenshots without email">
                <p>
                  On {family.name}’s phone, open{' '}
                  <Link
                    href={`/send/${id}`}
                    prefetch={false}
                    className="underline underline-offset-4"
                  >
                    this page
                  </Link>
                  , sign in with their email address and add it to the home screen. After that, a
                  screenshot takes a few taps.
                </p>
              </Fold>
            </li>
            <li>
              <Fold title="Keep our emails out of spam">
                <p>
                  Mail from new addresses often lands in spam. In Gmail on a computer, do this once
                  for everyone here:
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-6">
                  <li>
                    Open Settings, then “See all settings”, then “Filters and Blocked Addresses”.
                  </li>
                  <li>
                    Choose “Create a new filter” and put{' '}
                    <span className="wrap-anywhere">{family.inboxAddress}</span> in “From”.
                  </li>
                  <li>Choose “Create filter”, tick “Never send it to Spam”, and save.</li>
                </ol>
              </Fold>
            </li>
          </ul>
        </>
      }
    >
      {problems[outcome] && <Problem>{problems[outcome]}</Problem>}
      {outcomes[outcome] && (
        <p role="status" className="mb-6 rounded-lg border-2 border-ink bg-paper px-5 py-4">
          {outcomes[outcome]}
        </p>
      )}
      {!canChange && (
        <p className="mb-9">
          <a href={loginUrl(path)} className={button.outline}>
            Use your passkey to change anything here
          </a>
        </p>
      )}
      {sections.map(({ role, title, about, add: addLabel }) => (
        <section key={role} className="mb-11">
          <h2 className="subtitle">{title}</h2>
          <p className="mt-1 mb-3.5 text-base text-muted">
            {about}
            {role === 'guardian' &&
              guardians.length === 1 &&
              ' Add a second one: if you lose your passkey, only another guardian can let you back in.'}
          </p>
          <ul className="border-ink border-t-2">
            {members
              .filter((member) => member.role === role)
              .map((member) => (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 border-line border-b py-3 text-base text-muted"
                >
                  <div className="min-w-0">
                    <p>
                      <b className="font-semibold text-ink text-xl tracking-tight">{member.name}</b>
                      {member.relationship &&
                        `, ${relationshipNames[member.relationship].toLowerCase()}`}
                    </p>
                    <p className="wrap-anywhere">{member.email}</p>
                    <p>{statusOf(member)}</p>
                  </div>
                  {canChange && (
                    <div className="flex gap-5">
                      <form action={resend.bind(null, id, member.id)}>
                        <Submit look="link" label={`Send ${member.name} a new link`}>
                          New link
                        </Submit>
                      </form>
                      <form action={remove.bind(null, id, member.id)}>
                        <Submit look="link" label={`Remove ${member.name}`}>
                          Remove
                        </Submit>
                      </form>
                    </div>
                  )}
                </li>
              ))}
          </ul>
          {canChange && (
            <Fold title={addLabel}>
              <form action={add.bind(null, id)} className="grid max-w-md gap-4">
                <input type="hidden" name="role" value={role} />
                <Field label="Name" name="name" />
                {role === 'contact' && (
                  <Relationship label={`They are ${family.name}’s`} name="relationship" />
                )}
                <Field label="Email address" name="email" type="email" />
                <Language name="locale" preferred={role === 'parent' ? 'hi' : 'en'} />
                <div>
                  <Submit>Add</Submit>
                </div>
              </form>
            </Fold>
          )}
        </section>
      ))}
      {canChange && (
        <div className="border-ink border-t-2">
          <Fold title="Delete this family">
            <p>
              {family.name} will get no more answers from us. We’ll email the guardians and parents
              to say so. All messages go right away, and names, addresses and the inbox within a
              day. This can’t be undone.
            </p>
            <form action={deleteEverything.bind(null, id)} className="mt-4 grid gap-4">
              <label className="flex items-baseline gap-3">
                <input type="checkbox" required className="size-4.5 accent-ink" />
                I’ve told {family.name} to stop forwarding messages
              </label>
              <div>
                <Submit>Delete everything</Submit>
              </div>
            </form>
          </Fold>
        </div>
      )}
    </Page>
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 font-semibold hover:underline [&::-webkit-details-marker]:hidden">
        {title}
        <svg
          width="14"
          height="14"
          viewBox="0 0 14 14"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
          className="shrink-0 group-open:rotate-45"
        >
          <path d="M7 0v14M0 7h14" />
        </svg>
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}
