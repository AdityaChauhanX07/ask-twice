import { Page, SignOut } from '../../ui';

export default function CheckNotFound() {
  return (
    <Page title="This link isn’t for this account or passkey" menu={null}>
      <p>
        Sign out, then open the link from your email again. Sign in with the address it was sent to
        and the passkey you made when you joined your family. If it still doesn’t work, call the
        person who needs your answer.
      </p>
      <SignOut />
    </Page>
  );
}
