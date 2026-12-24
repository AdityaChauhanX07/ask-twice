import type { Role } from '@ask-twice/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentMembers, findGuardian, isFresh, type Member } from '@/server/families';
import { loginUrl, requireSignIn } from '@/server/sign-in';
import { relationshipNames } from '../../../relationships';
import { Submit } from '../../../submit';
import { Field, Language, Page, Problem, Relationship, UsePasskey } from '../../../ui';
import { add, deleteEverything, remove, resend } from './actions';

export const metadata: Metadata = { title: 'People · Ask Twice' };

const outcomes: Record<string, string> = {
  added: 'Added. We’ve emailed them a link, and told the rest of the family.',
  removed: 'Removed. We’ve told the rest of the family.',
  invited: 'We’ve emailed them a new link. The old one no longer works.',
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
    <Page title="People" back={{ href: `/family/${id}`, label: `${family.name}’s Ask Twice` }}>
      {outcomes[outcome] && <Problem>{outcomes[outcome]}</Problem>}
      <p>When a message asks for money, {family.name} forwards it to</p>
      <p className="mt-1 break-all font-extrabold text-xl">{family.inboxAddress}</p>
      <p className="mt-2">
        <Link href={`/family/${id}/card`} className="underline">
          Print a card for the fridge
        </Link>
      </p>
      <details className="mt-6">
        <summary className="cursor-pointer font-semibold">Send screenshots without email</summary>
        <p className="mt-2">
          On {family.name}’s phone, open{' '}
          <Link href={`/send/${id}`} prefetch={false} className="underline">
            this page
          </Link>
          , sign in with their email address and add it to the home screen. After that, a screenshot
          takes a few taps.
        </p>
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer font-semibold">Keep our emails out of spam</summary>
        <p className="mt-2">
          Mail from new addresses often lands in spam. In Gmail on a computer, do this once for
          everyone here:
        </p>
        <ol className="mt-2 list-decimal pl-6">
          <li>Open Settings, then “See all settings”, then “Filters and Blocked Addresses”.</li>
          <li>
            Choose “Create a new filter” and put{' '}
            <span className="break-all">{family.inboxAddress}</span> in “From”.
          </li>
          <li>Choose “Create filter”, tick “Never send it to Spam”, and save.</li>
        </ol>
      </details>

      {!canChange && (
        <p className="mt-8 rounded-lg border border-line px-4 py-3">
          To add or remove anyone, or delete the family,{' '}
          <a href={loginUrl(path)} className="font-semibold underline">
            sign in again with your passkey
          </a>
          .
        </p>
      )}
      {sections.map(({ role, title, about, add: addLabel }) => (
        <section key={role} className="mt-10">
          <h2 className="font-extrabold text-xl">{title}</h2>
          <p className="text-base text-muted">{about}</p>
          {role === 'guardian' && guardians.length === 1 && (
            <p className="mt-2 text-base">
              Add a second one. If you lose your passkey, only another guardian can let you back in.
            </p>
          )}
          <ul className="mt-3 divide-y divide-line border-line border-y">
            {members
              .filter((member) => member.role === role)
              .map((member) => (
                <li key={member.id} className="py-3">
                  <p className="font-semibold">
                    {member.name}
                    {member.relationship && (
                      <span className="font-normal text-muted">
                        , {relationshipNames[member.relationship].toLowerCase()}
                      </span>
                    )}
                  </p>
                  <p className="break-all text-base">{member.email}</p>
                  <p className="text-base text-muted">{statusOf(member)}</p>
                  {canChange && (
                    <div className="mt-1 flex gap-5">
                      <form action={resend.bind(null, id, member.id)}>
                        <Submit look="link" label={`Send ${member.name} a new link`}>
                          Send a new link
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
            <details className="mt-3">
              <summary className="cursor-pointer font-semibold">{addLabel}</summary>
              <form action={add.bind(null, id)} className="mt-4 grid gap-4">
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
            </details>
          )}
        </section>
      ))}
      {canChange && (
        <details className="mt-12 border-line border-t pt-6">
          <summary className="cursor-pointer font-semibold">Delete this family</summary>
          <p className="mt-2">
            {family.name} will get no more answers from us. We’ll email the guardians and parents to
            say so. All messages go right away, and names, addresses and the inbox within a day.
            This can’t be undone.
          </p>
          <form action={deleteEverything.bind(null, id)} className="mt-4 grid gap-4">
            <label className="flex items-baseline gap-3">
              <input type="checkbox" required />
              I’ve told {family.name} to stop forwarding messages
            </label>
            <div>
              <Submit>Delete everything</Submit>
            </div>
          </form>
        </details>
      )}
    </Page>
  );
}
