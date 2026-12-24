import type { Metadata } from 'next';
import { Page, SignOut } from '../../ui';

export const metadata: Metadata = { title: 'Family deleted · Ask Twice' };

export default function DeletedPage() {
  return (
    <Page title="Your family is deleted">
      <p>
        The messages are gone, and so is everyone’s access. Names, email addresses and the inbox go
        within a day. We’ve emailed the guardians and parents, so nobody waits for an answer that
        won’t come.
      </p>
      <SignOut />
    </Page>
  );
}
