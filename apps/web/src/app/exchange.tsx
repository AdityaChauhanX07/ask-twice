'use client';

import type { Locale } from '@ask-twice/core';
import Link from 'next/link';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Board } from './board/board';
import { BoardPicture } from './board/picture';
import { type BoardState, calls, sharmas } from './board/state';
import { button } from './button';
import { Editions } from './editions';
import { samples } from './sample';

type Step = 'start' | 'priya' | 'arun' | 'ask' | 'ringing' | 'no' | 'yes' | 'nobody';

const asksAt = 4;
const givesUpAt = 23;
const toStep: Step[] = ['ask', 'priya', 'arun'];

const wrongPerson = (who: string, jack: number): BoardState => ({
  display: [`not ${who}’s to say`, 'try Rohan', '4:03 pm'],
  lamps: ['soft', jack === 1 ? 'on' : 'off', jack === 2 ? 'on' : 'off'],
  onHold: true,
  cordTo: jack,
});

function boardAt(step: Step, minute: number, sum: string): BoardState {
  switch (step) {
    case 'start':
      return calls.waiting('4:02 pm', sum);
    case 'priya':
      return wrongPerson('Priya', 1);
    case 'arun':
      return wrongPerson('Arun', 2);
    case 'ask':
      return calls.asking('4:04 pm');
    case 'ringing': {
      const time = `4:${String(minute).padStart(2, '0')} pm`;
      return minute < asksAt + 10 ? calls.asking(time) : calls.askingPriyaToo(time);
    }
    case 'no':
      return calls.no('4:08 pm');
    case 'yes':
      return calls.yes('4:08 pm', sum);
    case 'nobody':
      return calls.nobody('4:23 pm');
  }
}

/** The home page's demo: move the cord to the right person, then answer as that person. */
export function Exchange() {
  const [locale, setLocale] = useState<Locale>('en');
  const [step, setStep] = useState<Step>('start');
  const [minute, setMinute] = useState(asksAt);
  const text = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const sample = samples[locale];
  const board = useMemo(() => boardAt(step, minute, sample.onDisplay), [step, minute, sample]);
  const isOver = step === 'no' || step === 'yes' || step === 'nobody';

  function go(next: Step) {
    setStep(next);
    // The button that was pressed is about to go away.
    title.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (step !== 'ringing') return;
    let now = asksAt;
    const timer = setInterval(() => {
      now += 1;
      setMinute(now);
      if (now === givesUpAt) setStep('nobody');
    }, 270);
    return () => {
      clearInterval(timer);
      setMinute(asksAt);
    };
  }, [step]);

  const connect = (
    <button type="button" className={button.link} onClick={() => go('ask')}>
      Or connect him for me
    </button>
  );
  const next = (
    <>
      <Link href="/family/new" prefetch={false} className={button.main}>
        Set it up for your family
      </Link>
      <button type="button" className={button.outline} onClick={() => go('ask')}>
        Try another answer
      </button>
    </>
  );

  const says: Record<Step, { title: ReactNode; text: ReactNode; actions?: ReactNode }> = {
    start: {
      title: 'Put her through to the real Rohan.',
      text: `A new number says it’s Sunita’s son and wants ${sample.money}. Take the red cord and plug it in under Rohan’s name.`,
      actions: connect,
    },
    priya: {
      title: 'Priya can’t answer for Rohan.',
      text: 'Only the person the message claims to be can say yes. Move the cord to Rohan.',
      actions: connect,
    },
    arun: {
      title: 'Arun can’t answer for Rohan.',
      text: 'Only the person the message claims to be can say yes. Move the cord to Rohan.',
      actions: connect,
    },
    ask: {
      title: 'You’re Rohan now. Did you send this?',
      text: (
        <>
          <span lang={sample.lang} className="block font-medium text-ink">
            {sample.text}
          </span>
          {sample.meaning && <span className="mt-1 block text-base">{sample.meaning}</span>}
          <span className="mt-1.5 block text-base">
            For real, he signs in with his passkey before he sees it.
          </span>
        </>
      ),
      actions: (
        <>
          <button type="button" className={button.main} onClick={() => go('no')}>
            No, I didn’t
          </button>
          <button type="button" className={button.outline} onClick={() => go('yes')}>
            Yes, I sent it
          </button>
          <button type="button" className={button.outline} onClick={() => go('ringing')}>
            Let it ring
          </button>
        </>
      ),
    },
    ringing: {
      title: 'Nobody’s picking up.',
      text: 'After 10 minutes we ask his sister Priya too. Sunita is still on hold.',
    },
    no: {
      title: (
        <>
          Rohan picked up.
          <br /> It wasn’t him.
        </>
      ),
      text: `Sunita is told not to pay and not to reply to that number. She keeps her ${sample.money}.`,
      actions: next,
    },
    yes: {
      title: 'It really was him.',
      text: 'Sunita is told that Rohan confirmed it, and to check the amount and the address before she pays.',
      actions: next,
    },
    nobody: {
      title: 'No answer means don’t pay.',
      text: 'After 20 minutes Sunita is told to wait until she has spoken to Rohan on the number she’s always used.',
      actions: next,
    },
  };
  const said = says[step];

  return (
    <>
      <Board
        state={board}
        plates={sharmas[locale]}
        locale={locale}
        view={isOver ? 'answered' : 'home'}
        below={text}
        hint={step === 'start'}
        onPlug={
          isOver || step === 'ringing'
            ? undefined
            : (jack) => setStep(jack === null ? 'start' : (toStep[jack] ?? 'start'))
        }
      />
      <div
        ref={text}
        className="pointer-events-none relative mx-4 grid gap-x-14 gap-y-3 pt-2 *:pointer-events-auto md:mx-14 md:min-h-41 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:content-start md:pt-4.5"
      >
        <h1 ref={title} tabIndex={-1} className="title outline-none">
          {said.title}
        </h1>
        <div>
          <p className="max-w-[30rem] text-muted md:text-[1.1875rem]">{said.text}</p>
          {said.actions && <div className="mt-3.5 flex flex-wrap gap-2.5">{said.actions}</div>}
        </div>
      </div>
      <div className="pointer-events-none relative min-h-0 flex-1 pt-5.75">
        <BoardPicture className="mx-auto max-md:px-4 md:w-[min(78.5%,(100svh-290px)*2.047)]" />
      </div>
      <div className="pointer-events-none relative mx-4 flex items-end gap-10 pb-3 text-base text-muted md:mx-14 md:pb-4.5">
        <div className={step === 'start' ? '' : 'invisible max-md:hidden'}>
          <Editions shown={locale} show={setLocale} />
        </div>
        <p
          className={`max-w-112 max-lg:hidden [@media(max-height:719px)]:hidden ${isOver ? 'invisible' : ''}`}
        >
          Telephone operators could put you through to one particular person, not just a number. Ask
          Twice does that for messages.
        </p>
        <p className={`ml-auto max-md:hidden ${isOver ? 'invisible' : ''}`}>
          Sunita and Rohan are made up. The scam isn’t.
        </p>
        {step !== 'start' && (
          <button
            type="button"
            onClick={() => go('start')}
            className="pointer-events-auto max-md:ml-auto -my-1.5 cursor-pointer whitespace-nowrap rounded-full bg-ground px-4 py-1.5 text-ink underline underline-offset-5"
          >
            Start over
          </button>
        )}
      </div>
    </>
  );
}
