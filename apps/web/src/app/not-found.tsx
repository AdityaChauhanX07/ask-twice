import Link from 'next/link';
import { Page } from './ui';

export default function NotFound() {
  return (
    <Page title="There’s nothing here for you">
      <p>
        The link may be old, or meant for someone else. If you have two email addresses, you may be
        signed in with the other one.
      </p>
      <p className="mt-6">
        <Link href="/" className="font-semibold underline">
          Go to the start page
        </Link>
      </p>
    </Page>
  );
}
