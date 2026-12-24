'use client';

import type { Locale } from '@ask-twice/core';
import Link from 'next/link';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Board } from '../board/board';
import { type BoardState, calls, sharmas } from '../board/state';
import { button } from '../button';
import { Editions } from '../editions';
import { Mark } from '../frame';
import { type Sample, samples } from '../sample';
import { pageText } from '../send/text';
import { useMedia } from '../use-media';
import { Phone, type PhoneLook, PhoneTitle } from './phone';

type Reply = Record<Locale, { subject: string; text: string }>;
export type Replies = Record<'hold' | 'no' | 'yes' | 'nobody', Reply>;

type Step = 'send' | 'held' | 'note' | 'passkey' | 'ask' | 'no' | 'yes' | 'notSure' | 'nobody';

// Minutes past four. One of them takes this long on the page.
const minuteMs = 2600;
const sentAt = 3;
const givesUpAt = 23;

const isWaiting = (step: Step) => !['send', 'no', 'yes', 'nobody'].includes(step);
const hisSteps: Step[] = ['note', 'passkey', 'ask', 'notSure'];

const tales: Record<Step, [title: string, text: string]> = {
  send: [
    'Her phone, the exchange, his phone.',
    'Sunita has a message that says it’s from Rohan. Press the button on her phone to send it in.',
  ],
  held: [
    'Sunita is on hold.',
    'She’s told to wait before anything is checked. Then Rohan’s line rings.',
  ],
  note: ['Sunita is on hold.', 'Now Rohan’s line is ringing. Open it on his phone.'],
  passkey: [
    'Only Rohan can pick up.',
    'A scammer can copy his photo and say he has a new number. They can’t copy the passkey on his phone.',
  ],
  ask: [
    'Now it’s up to him.',
    'If he’s busy for 10 minutes, we ask his sister Priya too. After 20, Sunita is told not to pay.',
  ],
  no: [
    'It wasn’t him.',
    'Sunita’s phone changed by itself. Nobody had to judge whether the message looked like a scam.',
  ],
  yes: [
    'It really was him.',
    'She still compares the amount and the address, because those are what a scammer would change.',
  ],
  notSure: [
    'Not sure isn’t a yes.',
    'So we ask his sister Priya next, and Sunita stays on hold until somebody knows.',
  ],
  nobody: [
    'Silence means don’t pay.',
    'Twenty minutes went by with no answer, so she’s told to wait until they have spoken.',
  ],
};

function boardAt(step: Step, minute: number, sum: string): BoardState {
  const time = `4:${String(minute).padStart(2, '0')} pm`;
  switch (step) {
    case 'send':
      return calls.quiet(time);
    case 'no':
    case 'yes':
    case 'notSure':
    case 'nobody':
      return calls[step](time, sum);
    default:
      return minute < sentAt + 10 ? calls.asking(time) : calls.askingPriyaToo(time);
  }
}

/** One made-up check from both sides, played by the visitor. Nothing here talks to the server. */
export function BothPhones({ replies }: { replies: Record<Locale, Replies> }) {
  const [locale, setLocale] = useState<Locale>('en');
  const [step, setStep] = useState<Step>('send');
  const [minute, setMinute] = useState(sentAt - 1);
  // Her phone changes a moment after he has answered.
  const [told, setTold] = useState<keyof Replies | null>(null);
  const [picked, setPicked] = useState<'hers' | 'his' | null>(null);
  const isWide = useMedia('(min-width: 70rem)');
  const { onDisplay } = samples[locale];
  const board = useMemo(() => boardAt(step, minute, onDisplay), [step, minute, onDisplay]);

  function go(next: Step) {
    setStep(next);
    setPicked(null);
  }

  const waiting = isWaiting(step);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setMinute((now) => now + 1), minuteMs);
    return () => clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    if (waiting && minute >= givesUpAt) setStep('nobody');
  }, [waiting, minute]);

  useEffect(() => {
    if (step === 'held') {
      const timer = setTimeout(() => setStep('note'), 1100);
      return () => clearTimeout(timer);
    }
    if (step === 'no' || step === 'yes' || step === 'nobody') {
      const timer = setTimeout(() => setTold(step), 650);
      return () => clearTimeout(timer);
    }
  }, [step]);

  const restart = () => {
    setTold(null);
    setMinute(sentAt - 1);
    go('send');
  };
  const askAgain = () => {
    setTold('hold');
    setMinute(sentAt + 2);
    go('ask');
  };

  const time = `4:${String(minute).padStart(2, '0')}`;
  const shown = picked ?? (hisSteps.includes(step) ? 'his' : 'hers');
  const [title, text] = tales[step];

  return (
    <>
      {isWide && (
        <Board state={board} plates={sharmas[locale]} locale={locale} view="betweenPhones" />
      )}
      <div className="relative mx-4 grid gap-x-7 gap-y-5 max-md:justify-items-center md:mx-14 md:grid-cols-[1fr_300px_300px_1fr] board:grid-cols-[300px_minmax(0,1fr)_300px]">
        <div
          aria-live="polite"
          className="pt-3 text-center md:col-span-4 board:col-span-1 board:col-start-2 board:row-start-1"
        >
          <h1 className="title board:text-[clamp(1.75rem,min(3vw,5.6svh),2.75rem)]">{title}</h1>
          <p className="mx-auto mt-3 max-w-lg text-muted">{text}</p>
          {step === 'send' && (
            <div className="mt-4 flex justify-center">
              <Editions shown={locale} show={setLocale} />
            </div>
          )}
          {['no', 'yes', 'nobody'].includes(step) && (
            <p className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button type="button" className={button.main} onClick={askAgain}>
                Try another answer
              </button>
              <Link href="/demo/live" prefetch={false} className={button.outline}>
                Do it with your own phone
              </Link>
            </p>
          )}
        </div>

        <div className="flex gap-2 md:hidden">
          {(['hers', 'his'] as const).map((whose) => (
            <button
              key={whose}
              type="button"
              aria-pressed={shown === whose}
              onClick={() => setPicked(whose)}
              className="min-h-10 cursor-pointer rounded-full border-2 border-ink px-4 font-semibold text-base aria-pressed:bg-ink aria-pressed:text-white"
            >
              {whose === 'hers' ? 'Sunita’s phone' : 'Rohan’s phone'}
            </button>
          ))}
        </div>

        <div
          className={`md:col-start-2 board:col-start-1 board:row-start-1 ${shown === 'hers' ? '' : 'max-md:hidden'}`}
        >
          <HerPhone
            time={time}
            told={step === 'send' ? null : (told ?? 'hold')}
            replies={replies[locale]}
            locale={locale}
            minutesLeft={givesUpAt - minute}
            send={() => {
              setMinute(sentAt);
              go('held');
            }}
          />
        </div>
        <div
          className={`md:col-start-3 board:row-start-1 ${shown === 'his' ? '' : 'max-md:hidden'}`}
        >
          <HisPhone time={time} step={step} locale={locale} go={go} />
          {step !== 'send' && (
            <p className="mt-2 text-right">
              <button type="button" className={`${button.link} text-base`} onClick={restart}>
                Start over
              </button>
            </p>
          )}
        </div>
      </div>
    </>
  );
}

const looks: Record<keyof Replies, PhoneLook> = {
  hold: 'hold',
  no: 'stop',
  yes: 'plain',
  nobody: 'stop',
};

const newNumber: Record<Locale, string> = { en: 'New number, 4:02', hi: 'नया नंबर, 4:02' };
const waitsFor: Record<Locale, (minutes: number) => string> = {
  en: (minutes) => `An answer within ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
  hi: (minutes) => `${minutes} मिनट के अंदर जवाब मिलेगा`,
};

type HerPhoneProps = {
  time: string;
  /** What she was last told, or null if she hasn't sent the message yet. */
  told: keyof Replies | null;
  replies: Replies;
  locale: Locale;
  minutesLeft: number;
  send: () => void;
};

function HerPhone({ time, told, replies, locale, minutesLeft, send }: HerPhoneProps) {
  const sample = samples[locale];
  const text = pageText[locale];
  if (!told) {
    return (
      <>
        <Phone owner="Sunita" time={time} look="plain" lang={locale}>
          <PhoneTitle>{text.title}</PhoneTitle>
          <div className="my-4 rounded-lg bg-[#e2dfd5] px-3 pt-2.5 pb-3.5 text-base">
            <span className="text-muted text-sm">{newNumber[locale]}</span>
            <p
              lang={sample.lang}
              className="wrap-anywhere mt-2 mr-5 rounded-xl rounded-tl-sm bg-white px-3 py-2"
            >
              {sample.text}
              <br />
              {sample.destination}
            </p>
          </div>
          <button
            type="button"
            onClick={send}
            className={`${button.main} mt-auto min-h-15 text-xl`}
          >
            {text.send}
          </button>
          <p className="mt-3 text-muted text-sm">{text.deletion}</p>
        </Phone>
        {locale !== 'en' && (
          <Caption>
            {sample.meaning} The button says “{pageText.en.send}”.
          </Caption>
        )}
      </>
    );
  }

  const { [locale]: reply, en } = replies[told];
  const minutes = Math.max(1, minutesLeft);
  return (
    <>
      <Phone owner="Sunita" time={time} look={looks[told]} lang={locale}>
        <PhoneTitle large={told !== 'yes'}>{reply.subject}</PhoneTitle>
        <p className="wrap-anywhere mt-3">{reply.text}</p>
        {told === 'hold' && (
          <div className="mt-auto pt-3">
            <b className="font-semibold">{waitsFor[locale](minutes)}</b>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink/20">
              <span
                className="block h-full bg-ink transition-[width] duration-1000"
                style={{ width: `${minutesLeft * 5}%` }}
              />
            </span>
          </div>
        )}
        <p
          lang={sample.lang}
          className={`-mx-2 -mb-2 rounded-2xl rounded-b-[1.6rem] bg-ink/12 px-3.5 pt-2.5 pb-3 text-base ${told === 'hold' ? 'mt-3.5' : 'mt-auto'}`}
        >
          <span lang={locale} className="block text-sm">
            {newNumber[locale]}
          </span>
          {sample.text.slice(0, 56)}…
        </p>
      </Phone>
      {locale !== 'en' && (
        <Caption>
          {en.subject}. {en.text}
        </Caption>
      )}
    </>
  );
}

const Caption = ({ children }: { children: ReactNode }) => (
  <p className="mt-2 max-w-75 px-2 text-muted text-sm">{children}</p>
);

type HisPhoneProps = { time: string; step: Step; locale: Locale; go: (next: Step) => void };

function HisPhone({ time, step, locale, go }: HisPhoneProps) {
  const sample = samples[locale];
  switch (step) {
    case 'send':
    case 'held':
    case 'note':
      return (
        <Phone owner="Rohan" time={time} look="wallpaper">
          <p className="mt-6 text-center text-[5rem] tabular-nums leading-none tracking-tighter">
            {time}
          </p>
          <p className="mt-1 text-center">Wednesday, 23 December</p>
          {step === 'note' ? (
            <button
              type="button"
              onClick={() => go('passkey')}
              className="-mx-2.5 mt-8 cursor-pointer motion-safe:animate-arrive rounded-2xl bg-[#faf8f2] px-4 pt-3 pb-3.5 text-left text-base shadow-lg"
            >
              <span className="flex items-center gap-2 text-muted text-sm">
                <Mark />
                Ask Twice
                <span className="ml-auto">now</span>
              </span>
              <b className="mt-1.5 block font-semibold text-lg">Did you send this to Sunita?</b>
              Sunita got a message that says it’s from you.
            </button>
          ) : (
            <p className="mt-auto text-center text-base">In a meeting until 5 pm</p>
          )}
        </Phone>
      );
    case 'passkey':
      return (
        <Phone owner="Rohan" time={time} look="plain">
          <PhoneTitle>Sign in to answer</PhoneTitle>
          <p className="mt-3">We only take an answer from the passkey you joined with.</p>
          <button
            type="button"
            onClick={() => go('ask')}
            className="group my-auto grid cursor-pointer justify-items-center gap-1"
          >
            <Fingerprint />
            <b className="font-semibold">Touch to use your passkey</b>
            <span className="text-base text-muted">rohan@example.com</span>
          </button>
        </Phone>
      );
    case 'ask':
      return (
        <Phone owner="Rohan" time={time} look="plain">
          <PhoneTitle>Did you send this to Sunita?</PhoneTitle>
          <p lang={sample.lang} className="mt-3 text-base text-muted">
            {sample.text}
          </p>
          <p className="mt-4 font-semibold text-4xl tracking-tight">{sample.money}</p>
          <p className="mt-1">to {sample.destination}</p>
          <div className="mt-auto grid gap-2 pt-3">
            <button type="button" className={button.main} onClick={() => go('no')}>
              No, I didn’t send this
            </button>
            <button type="button" className={button.outline} onClick={() => go('yes')}>
              Yes, I sent exactly this
            </button>
            <button
              type="button"
              className={`${button.link} justify-center text-base`}
              onClick={() => go('notSure')}
            >
              I’m not sure
            </button>
          </div>
        </Phone>
      );
    case 'no':
      return (
        <Done time={time} sample={sample} title="You said no">
          We’re telling Sunita not to pay and not to reply to that number.
        </Done>
      );
    case 'yes':
      return (
        <Done time={time} sample={sample} title="You said yes">
          We’re telling Sunita that you confirmed it.
        </Done>
      );
    case 'notSure':
      return (
        <Done time={time} sample={sample} title="You weren’t sure">
          Please call Sunita now, before they pay anyone.
        </Done>
      );
    case 'nobody':
      return (
        <Done time={time} sample={sample} title="This check has closed">
          The time to answer has passed. Please call Sunita yourself: they were asked not to pay
          until they have spoken to you.
        </Done>
      );
  }
}

type DoneProps = { time: string; sample: Sample; title: string; children: ReactNode };

function Done({ time, sample, title, children }: DoneProps) {
  return (
    <Phone owner="Rohan" time={time} look="plain">
      <PhoneTitle>{title}</PhoneTitle>
      <p className="mt-3">{children}</p>
      <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-2 border-line border-t pt-4 text-base *:odd:text-muted *:even:wrap-anywhere *:even:font-medium">
        <dt>Message</dt>
        <dd lang={sample.lang}>{sample.text.slice(0, 33)}…</dd>
        <dt>Amount</dt>
        <dd>{sample.money}</dd>
        <dt>To</dt>
        <dd>{sample.destination}</dd>
      </dl>
    </Phone>
  );
}

function Fingerprint() {
  return (
    <svg
      viewBox="0 0 58 58"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      aria-hidden="true"
      className="mb-3 size-24 rounded-full border-2 border-ink p-4 group-hover:bg-ink group-hover:text-white"
    >
      <path d="M14 18c4-6 9-9 15-9s11 3 15 9M10 29c0-3 .6-5 1.7-7.5M29 16c-8 0-14 6-14 14 0 5-1 8-3 11" />
      <path d="M29 16c8 0 14 6 14 14 0 4-.3 7-1 10M29 23c-4 0-7 3-7 7 0 7-2 11-5 16" />
      <path d="M29 23c4 0 7 3 7 7 0 8-1.5 13-4 18M29 30c0 8-2 13-5 18" />
    </svg>
  );
}
