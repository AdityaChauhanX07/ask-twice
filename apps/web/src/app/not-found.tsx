import Link from 'next/link';
import { button } from './button';
import { Page } from './ui';

export default function NotFound() {
  return (
    <Page title="Wrong number.">
      <p>
        The link may be old, or meant for someone else. If you have two email addresses, you may be
        signed in with the other one.
      </p>
      <p className="mt-6">
        <Link href="/" className={button.main}>
          Go to the start page
        </Link>
      </p>
    </Page>
  );
}
