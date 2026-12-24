import type { Metadata } from 'next';
import Link from 'next/link';
import { requireSignIn } from '@/server/sign-in';
import { Submit } from '../../submit';
import { Field, Language, Page, Problem, Relationship, UsePasskey } from '../../ui';
import { create } from './actions';

export const metadata: Metadata = { title: 'Set up your family · Ask Twice' };

const problems: Record<string, string> = {
  invalid: 'Please check the names and the email address. Names can only have letters.',
  too_many: 'You already look after as many families as we allow.',
  no_inboxes: 'We can’t take on new families right now. Please try again in a few days.',
};

type Props = { searchParams: Promise<{ problem?: string }> };

export default async function NewFamilyPage({ searchParams }: Props) {
  const { problem = '' } = await searchParams;
  const signIn = await requireSignIn('/family/new');
  if (!signIn.passkeyId) return <UsePasskey returnTo="/family/new" />;

  return (
    <Page title="Set up Ask Twice for your parent">
      <p>
        They get their own address to forward messages to. When a message says it’s from you, we ask
        you.
      </p>
      {problems[problem] && <Problem>{problems[problem]}</Problem>}

      <form action={create} className="mt-8 grid gap-10">
        <fieldset className="grid gap-4">
          <legend className="mb-3 font-extrabold text-xl">Your parent</legend>
          <Field label="Their name" name="parentName" placeholder="Sunita" />
          <Field label="The email address they’ll forward from" name="parentEmail" type="email" />
          <Language name="parentLocale" preferred="hi" />
        </fieldset>
        <fieldset className="grid gap-4">
          <legend className="mb-3 font-extrabold text-xl">You</legend>
          <Field label="The name they know you by" name="guardianName" placeholder="Rohan" />
          <Relationship label="You are their" name="relationship" />
          <Language name="guardianLocale" preferred="en" />
          <p className="text-base text-muted">We’ll write to you at {signIn.email}.</p>
        </fieldset>
        <div>
          <p className="mb-4 text-base text-muted">
            We delete each message after 7 days. By setting this up you agree to{' '}
            <Link href="/privacy" target="_blank" className="underline">
              what we keep and who sees it
            </Link>
            .
          </p>
          <Submit>Set up</Submit>
        </div>
      </form>
    </Page>
  );
}
