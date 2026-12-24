import Link from 'next/link';
import { button } from './button';
import { Exchange } from './exchange';
import { Footer, Header, SiteMenu } from './frame';

export default function Home() {
  return (
    <main>
      <section className="group relative flex h-svh min-h-140 flex-col overflow-hidden">
        <div className="relative z-10">
          <Header>
            <SiteMenu />
          </Header>
        </div>
        <Exchange />
      </section>

      <section className="mx-4 grid gap-x-14 gap-y-8 border-line border-t py-14 md:mx-14 md:py-20 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <h2 className="title">Before your parents pay, we ask the real person.</h2>
        <div className="grid max-w-[30rem] gap-5 text-xl">
          <p>
            Scammers message parents pretending to be their children. A good fake reads exactly like
            the real thing, so we don’t judge the wording.
          </p>
          <p>
            Your parent forwards the message, and is told within a minute not to pay yet. We ask the
            person it claims to be from. Only the passkey on that person’s phone can say yes.
          </p>
          <p>If nobody answers in 20 minutes, the answer is no. We never call a payment safe.</p>
          <p className="mt-2 flex flex-wrap gap-2.5">
            <Link href="/family/new" prefetch={false} className={button.main}>
              Set it up for your parent
            </Link>
            <Link href="/demo" prefetch={false} className={button.outline}>
              See it on both phones
            </Link>
          </p>
          <p className="text-base text-muted md:hidden">
            Sunita and Rohan are made up. The scam isn’t.
          </p>
        </div>
      </section>
      <Footer />
    </main>
  );
}
