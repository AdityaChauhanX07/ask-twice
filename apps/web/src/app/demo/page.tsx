import { type Locale, type ReplyTemplate, renderReply } from '@ask-twice/core';
import type { Metadata } from 'next';
import Link from 'next/link';
import { button } from '../button';
import { Footer, Header, SiteMenu } from '../frame';
import { samples } from '../sample';
import { BothPhones, type Replies } from './both-phones';

export const metadata: Metadata = { title: 'A check on both phones · Ask Twice' };

const names: Record<Locale, string> = { hi: 'रोहन', en: 'Rohan' };

/** The same words a real parent gets. */
function repliesTo(message: Locale): Replies {
  const reply = (template: ReplyTemplate) => {
    const inWords = (locale: Locale) =>
      renderReply(template, locale, {
        ...samples[message],
        claimed: names[locale],
        by: names[locale],
      });
    return { hi: inWords('hi'), en: inWords('en') };
  };
  return {
    hold: reply('pause'),
    no: reply('denied'),
    yes: reply('confirmed'),
    nobody: reply('unverified'),
  };
}

export default function DemoPage() {
  return (
    <main>
      <section className="relative flex min-h-svh flex-col pb-6">
        <div className="relative">
          <Header>
            <SiteMenu />
          </Header>
        </div>
        <BothPhones replies={{ en: repliesTo('en'), hi: repliesTo('hi') }} />
      </section>

      <section className="mx-4 grid gap-x-14 gap-y-6 border-line border-t py-14 md:mx-14 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <h2 className="title">Now with your own phone.</h2>
        <div className="grid max-w-[30rem] justify-items-start gap-5 text-xl">
          <p>
            The phones above are a drawing. In the live demo you’re Rohan: send any message you like
            as Sunita, and our own model reads it.
          </p>
          <p>
            We email you to ask if it was you, and only your passkey can answer. It takes about two
            minutes, and everything is deleted after a day.
          </p>
          <Link href="/demo/live" prefetch={false} className={button.main}>
            Start as Rohan
          </Link>
        </div>
      </section>
      <Footer />
    </main>
  );
}
