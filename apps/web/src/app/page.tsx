import { templates } from '@ask-twice/core';
import Link from 'next/link';
import type { ReactNode } from 'react';

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 sm:py-20">
      <p className="font-extrabold">Ask Twice</p>
      <h1 className="mt-10 font-extrabold text-4xl leading-tight sm:text-6xl sm:leading-[1.05]">
        Before your parents pay, we ask the real person.
      </h1>
      <p className="mt-6 max-w-xl text-muted text-xl">
        Scammers message parents pretending to be their children. A good fake reads exactly like the
        real thing, so we don’t judge the wording. We check with the person it claims to be.
      </p>
      <p className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
        <Link
          href="/family"
          prefetch={false}
          className="inline-block rounded-lg bg-ink px-5 py-3 font-semibold text-white"
        >
          Set it up for your parent
        </Link>
        <Link href="/demo" prefetch={false} className="font-semibold underline">
          Try it with a made-up family
        </Link>
      </p>
      <p className="mt-4">
        <Link href="/send" prefetch={false} className="font-semibold underline">
          Send us a message to check
        </Link>{' '}
        <span lang="hi">(जांच के लिए संदेश भेजिए)</span>
      </p>

      <h2 className="mt-16 font-extrabold text-2xl">One afternoon in the Sharma family</h2>
      <ol className="mt-6">
        <Step time="4:02 pm" title="Sunita gets this from a number she doesn’t know">
          <p lang="hi-Latn">
            Mummy, Rohan bol raha hun. Mera phone kharab ho gaya, ye naya number hai. Urgent 20000
            bhejo rohan.k@examplebank pe
          </p>
        </Step>
        <Step time="4:03 pm" title="She forwards it, and hears back within a minute" tone="hold">
          <p lang="hi">{templates.pause.hi.text}</p>
          <p className="mt-3 text-base">{templates.pause.en.text}</p>
        </Step>
        <Step time="4:04 pm" title="Rohan gets a question on his own phone">
          <p>
            Mum forwarded a message that says it’s from you. It asks for ₹20,000 to
            rohan.k@examplebank. Did you send it?
          </p>
          <p className="mt-3 text-base text-muted">
            He answers with his passkey. Knowing his name and photo doesn’t get a scammer past that.
          </p>
        </Step>
        <Step time="4:09 pm" title="Sunita gets his answer" tone="stop">
          <p>Rohan says he did not send this. Don’t send money and don’t reply to that number.</p>
        </Step>
      </ol>

      <p className="mt-10 border-line border-t pt-6 text-muted">
        If nobody answers in 20 minutes, she is told not to pay until she has spoken to Rohan
        herself. Ask Twice never tells anyone a payment is safe.
      </p>
      <p className="mt-6 text-base">
        <Link href="/privacy" className="text-muted underline">
          What we keep, and who sees it
        </Link>
      </p>
    </main>
  );
}

const tones = {
  plain: 'border border-line',
  hold: 'bg-hold',
  stop: 'bg-stop text-white',
};

function Step({
  time,
  title,
  tone = 'plain',
  children,
}: {
  time: string;
  title: string;
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <li className="grid gap-x-6 pb-8 sm:grid-cols-[5rem_1fr]">
      <p className="pt-0.5 text-base text-muted tabular-nums">{time}</p>
      <div>
        <h3 className="font-semibold">{title}</h3>
        <div className={`mt-2 rounded-lg px-4 py-3 ${tones[tone]}`}>{children}</div>
      </div>
    </li>
  );
}
