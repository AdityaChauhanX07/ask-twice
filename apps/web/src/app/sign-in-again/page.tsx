import type { Metadata } from 'next';
import { loginUrl } from '@/server/sign-in';
import { button } from '../button';
import { Page } from '../ui';

export const metadata: Metadata = { title: 'Sign in again · Ask Twice', robots: { index: false } };

export default function SignInAgainPage() {
  return (
    <Page title="That sign-in didn’t go through." menu={null}>
      <p>
        A sign-in works once, and only for a few minutes. If you came here from a link in our email,
        open that link again.
      </p>
      <a href={loginUrl('/family')} className={`${button.main} mt-6`}>
        Sign in again
      </a>
    </Page>
  );
}
