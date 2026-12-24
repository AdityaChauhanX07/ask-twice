import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { readDraft } from '@/server/draft';
import { currentSignIn } from '@/server/sign-in';
import { Footer, Header, SiteMenu } from '../../frame';
import { UsePasskey } from '../../ui';
import { Setup } from './setup';

export const metadata: Metadata = { title: 'Set up your family · Ask Twice' };

const problems = {
  invalid: 'Please check the names and the email addresses. Names can only have letters.',
  too_many: 'You already look after as many families as we allow.',
  no_inboxes: 'We can’t take on new families right now. Please try again in a few days.',
};

type Props = { searchParams: Promise<{ problem?: string }> };

export default async function NewFamilyPage({ searchParams }: Props) {
  const { problem = '' } = await searchParams;
  const [signIn, draft] = await Promise.all([currentSignIn(), readDraft()]);
  const languages = (await headers()).get('accept-language') ?? '';
  // They filled in the form and then signed in with an emailed code.
  if (signIn && !signIn.passkeyId && draft) return <UsePasskey returnTo="/family/new/finish" />;

  return (
    <div className="flex min-h-svh flex-col">
      <Header>
        <SiteMenu />
      </Header>
      <Setup
        draft={draft}
        email={signIn?.passkeyId ? signIn.email : null}
        problems={problems}
        problem={problem}
        likelyLocale={/\bhi\b|-IN\b/i.test(languages) ? 'hi' : 'en'}
      />
      <Footer />
    </div>
  );
}
