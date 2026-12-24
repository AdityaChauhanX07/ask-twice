import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findInvite } from '@/server/families';
import { requireSignIn } from '@/server/sign-in';
import { button } from '../../button';
import { Submit } from '../../submit';
import { Page, SignOut, UsePasskey } from '../../ui';
import { accept, confirm } from './actions';

export const metadata: Metadata = {
  title: 'Join your family · Ask Twice',
  referrer: 'no-referrer',
  robots: { index: false },
};

type Invited = NonNullable<Awaited<ReturnType<typeof findInvite>>>;

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await findInvite(token);
  if (!found) notFound();
  const { invite, member } = found;

  if (!invite.usedAt && invite.expiresAt < new Date()) {
    return (
      <Page title="This link has expired" menu={null}>
        <p>Ask the person who set up Ask Twice for your family to send you a new one.</p>
      </Page>
    );
  }
  return member.role === 'parent' ? (
    <Parent token={token} {...found} />
  ) : (
    <Relative token={token} {...found} />
  );
}

const parentText = {
  en: {
    title: 'Your Ask Twice address',
    save: 'When a message asks for money or a code, forward it here before you do anything:',
    ask: 'Did this email reach your inbox, or was it in spam? If it was in spam, open it there and choose “Not spam”. Then press the button.',
    consent:
      'The guardians in your family can see the messages you send us. We delete them after 7 days. By pressing the button you agree to this.',
    more: 'What we keep',
    privacy: '/privacy',
    button: 'I got the email',
    done: 'Thank you. Now we know our emails reach you.',
    upload: 'Or send us a screenshot from this phone',
  },
  hi: {
    title: 'आपका Ask Twice पता',
    save: 'जब किसी संदेश में पैसे या कोड मांगा जाए, तो कुछ भी करने से पहले उसे यहां भेजें:',
    ask: 'यह ईमेल आपको इनबॉक्स में मिला या स्पैम में? अगर स्पैम में मिला, तो उसे वहां खोलकर “स्पैम नहीं है” चुनें। फिर नीचे का बटन दबाएं।',
    consent:
      'आपके परिवार के गार्जियन वे संदेश देख सकते हैं, जो आप हमें भेजते हैं। 7 दिन बाद हम उन्हें मिटा देते हैं। बटन दबाकर आप इससे सहमत होते हैं।',
    more: 'हम क्या-क्या रखते हैं',
    privacy: '/privacy#hi',
    button: 'मुझे ईमेल मिल गया',
    done: 'धन्यवाद। अब हमें पता है कि हमारे ईमेल आप तक पहुंचते हैं।',
    upload: 'या इसी फ़ोन से स्क्रीनशॉट भेजिए',
  },
};

function Parent({ token, invite, member, family }: Invited & { token: string }) {
  const text = parentText[member.locale];
  return (
    <div lang={member.locale}>
      <Page title={text.title} menu={null}>
        <p>{text.save}</p>
        <p className="mt-4 rounded-2xl bg-hold px-5 py-5 font-semibold text-2xl tracking-tight wrap-anywhere">
          {family.inboxAddress}
        </p>
        <p className="mt-2">
          <Link href={`/send/${family.id}`} prefetch={false} className={button.link}>
            {text.upload}
          </Link>
        </p>
        <div className="mt-8">
          {invite.usedAt ? (
            <p className="font-semibold">{text.done}</p>
          ) : (
            <form action={confirm.bind(null, token)}>
              <p className="mb-4">{text.ask}</p>
              <p className="mb-4">
                {text.consent}{' '}
                <Link href={text.privacy} target="_blank" className="underline underline-offset-4">
                  {text.more}
                </Link>
              </p>
              <Submit>{text.button}</Submit>
            </form>
          )}
        </div>
      </Page>
    </div>
  );
}

async function Relative({ token, invite, member, family }: Invited & { token: string }) {
  if (invite.usedAt) {
    return (
      <Page title="You’re on the board." menu={null}>
        <p>
          {member.role === 'contact'
            ? `If a message to ${family.name} says it’s from you, we’ll email you to ask. Answer with the passkey you just used.`
            : `You can now look after ${family.name}’s Ask Twice with the passkey you just used.`}
        </p>
        <p className="mt-4">
          Add <span className="font-semibold wrap-anywhere">{family.inboxAddress}</span> to your
          contacts, so our emails don’t end up in spam.
        </p>
      </Page>
    );
  }

  const path = `/join/${token}`;
  const signIn = await requireSignIn(path);
  if (signIn.email !== member.email) {
    return (
      <Page title="This invite is for another address" menu={null}>
        <p>
          You’re signed in as {signIn.email}. Sign out, open the link again and sign in with the
          address the invite was sent to.
        </p>
        <SignOut />
      </Page>
    );
  }
  if (!signIn.passkeyId) return <UsePasskey returnTo={path} />;
  return (
    <Page title={`Join ${family.name}’s board`} menu={null}>
      <p>
        {member.role === 'contact'
          ? `Scammers pretend to be family and ask for money. If ${family.name} gets a message with your name on it, we’ll ask you whether you sent it.`
          : `As a guardian you can change who is in the family. We’ll ask you to call ${family.name} when we can’t check a message ourselves.`}
      </p>
      <p className="mt-4">
        From now on we only accept answers from the passkey you just signed in with. If you lose it,
        ask for a new invite.
      </p>
      <form action={accept.bind(null, token)} className="mt-8">
        <p className="mb-4 text-base text-muted">
          By joining you agree to{' '}
          <Link href="/privacy" target="_blank" className="underline underline-offset-4">
            what we keep and who sees it
          </Link>
          .
        </p>
        <Submit>Join</Submit>
      </form>
    </Page>
  );
}
