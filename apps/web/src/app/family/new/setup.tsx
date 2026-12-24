'use client';

import type { Locale } from '@ask-twice/core';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useId, useMemo, useState, useTransition } from 'react';
import type { NewFamily } from '@/server/forms';
import { Board } from '../../board/board';
import type { BoardState, Plate } from '../../board/state';
import { button } from '../../button';
import { relationshipNames } from '../../relationships';
import { useMedia } from '../../use-media';
import { keep } from './actions';

type Person = { name: string; relationship: string; email: string; locale: Locale };

const nobody: Person = { name: '', relationship: '', email: '', locale: 'en' };
const maxOthers = 2;

export type Problems = Record<string, string>;
type Props = {
  draft: NewFamily | null;
  /** Null for someone who hasn't signed in. */
  email: string | null;
  problems: Problems;
  problem: string;
  /** What the parent probably reads, going by this visitor's browser. */
  likelyLocale: Locale;
};

export function Setup({ draft, email, problems, problem: before, likelyLocale }: Props) {
  const [parent, setParent] = useState<Person>({
    ...nobody,
    locale: likelyLocale,
    ...draft?.parent,
  });
  const [you, setYou] = useState<Person>({ ...nobody, ...draft?.guardian });
  const [others, setOthers] = useState<Person[]>(draft?.contacts ?? []);
  const [problem, setProblem] = useState(before);
  const [isBusy, start] = useTransition();
  const hasBoard = useMedia('(min-width: 64rem)');

  const board = useMemo<BoardState>(
    () => ({
      display: [`for ${parent.name || '…'}`, 'no calls yet', ''],
      lamps: ['off', 'off', 'off'],
      onHold: false,
      cordTo: null,
    }),
    [parent.name],
  );
  const plates = useMemo<Plate[]>(
    () =>
      [you, ...others].map(({ name, relationship }) => ({
        name: name || ' ',
        about:
          relationshipNames[relationship as keyof typeof relationshipNames]?.toLowerCase() ?? '',
        joined: false,
      })),
    [you, others],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    start(async () => {
      const kept = await keep({ parent, guardian: you, contacts: others });
      if ('next' in kept) location.assign(kept.next);
      else setProblem(kept.problem);
    });
  }

  const them = parent.name || 'your parent';
  const names = [you, ...others].map(({ name }) => name).filter(Boolean);
  const asked = new Intl.ListFormat('en', { type: 'disjunction' }).format(names);
  return (
    <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <form onSubmit={submit} className="mx-4 pt-2 pb-14 md:ml-14 lg:mr-0 lg:max-w-xl">
        <h1 className="title">Put names on the board.</h1>
        <p className="mt-4 text-muted">
          {names.length === 0
            ? 'When a message to your parent says it’s from one of these people, we ask that person. Nobody else can say yes.'
            : `When a message to ${them} says it’s from ${asked}, we put ${them} through to ${names.length > 1 ? 'that person' : asked}. Nobody else can say yes.`}
        </p>
        {problems[problem] && (
          <p role="alert" className="mt-5 rounded-lg bg-hold px-5 py-4">
            {problems[problem]}
          </p>
        )}

        <Row title="Your parent" person={parent} change={setParent} placeholder="Sunita">
          <Languages person={parent} change={setParent} />
          <Email
            person={parent}
            change={setParent}
            label="The email address they’ll forward from"
          />
        </Row>
        <Row title="You" person={you} change={setYou} placeholder="Rohan">
          <Relationships
            person={you}
            change={setYou}
            label={parent.name ? `You’re ${parent.name}’s` : 'You’re their'}
          />
          <Languages person={you} change={setYou} isWide />
        </Row>
        {others.map((other, i) => {
          const change = (next: Person) => setOthers(others.with(i, next));
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: people are only added and removed at the end
            <Row key={i} title="Someone else we can ask" person={other} change={change}>
              <Relationships
                person={other}
                change={change}
                label={parent.name ? `They’re ${parent.name}’s` : 'Who they are'}
              />
              <Email person={other} change={change} label="Their email address" />
              <Languages person={other} change={change} isWide />
            </Row>
          );
        })}
        <p className="flex gap-6">
          {others.length < maxOthers && (
            <button
              type="button"
              className={button.link}
              onClick={() => setOthers([...others, nobody])}
            >
              Add someone else we can ask
            </button>
          )}
          {others.length > 0 && (
            <button
              type="button"
              className={button.link}
              onClick={() => setOthers(others.slice(0, -1))}
            >
              Take the last one off
            </button>
          )}
        </p>

        <p className="mt-6 mb-4 text-base text-muted">
          {email
            ? `We’ll write to you at ${email}. `
            : 'Next you sign in with your email and make a passkey. That’s how we know an answer is really from you. '}
          We delete each message after 7 days. By setting this up you agree to{' '}
          <Link href="/privacy" target="_blank" className="underline underline-offset-4">
            what we keep and who sees it
          </Link>
          .
        </p>
        <button type="submit" disabled={isBusy} className={button.main}>
          {email ? 'Set it up' : 'Finish with a passkey'}
        </button>
      </form>
      <div className="relative max-lg:hidden">
        <div className="sticky top-0 h-svh">
          {hasBoard && <Board state={board} plates={plates} locale={parent.locale} view="beside" />}
        </div>
      </div>
    </div>
  );
}

type FieldProps = { person: Person; change: (next: Person) => void };

const cell =
  'h-12.5 w-full min-w-0 px-3.5 text-base outline-none focus:shadow-[inset_0_-3px_0_var(--color-stop)]';

/** One person, laid out like the name plates on the board. */
function Row({
  title,
  placeholder,
  person,
  change,
  children,
}: FieldProps & { title: string; placeholder?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="mt-5">
      <label htmlFor={id} className="mb-1.5 block text-base text-muted">
        {title}
      </label>
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border-2 border-ink bg-paper">
        <input
          id={id}
          required
          maxLength={40}
          autoComplete="off"
          placeholder={placeholder}
          value={person.name}
          onChange={({ target }) => change({ ...person, name: target.value })}
          className={`${cell} font-semibold text-xl placeholder:text-[#a39d8b]`}
        />
        {children}
      </div>
    </div>
  );
}

function Email({ person, change, label }: FieldProps & { label: string }) {
  return (
    <input
      type="email"
      required
      maxLength={254}
      autoComplete="off"
      aria-label={label}
      placeholder={label}
      value={person.email}
      onChange={({ target }) => change({ ...person, email: target.value })}
      className={`${cell} col-span-2 border-line border-t placeholder:text-muted`}
    />
  );
}

function Relationships({ person, change, label }: FieldProps & { label: string }) {
  return (
    <select
      required
      aria-label={label}
      value={person.relationship}
      onChange={({ target }) => change({ ...person, relationship: target.value })}
      className={`${cell} dropdown border-line pr-9 border-l`}
    >
      <option value="" disabled>
        {label}…
      </option>
      {Object.entries(relationshipNames).map(([relationship, title]) => (
        <option key={relationship} value={relationship}>
          {title}
        </option>
      ))}
    </select>
  );
}

function Languages({ person, change, isWide }: FieldProps & { isWide?: boolean }) {
  return (
    <select
      aria-label="Language for our emails"
      value={person.locale}
      onChange={({ target }) => change({ ...person, locale: target.value as Locale })}
      className={`${cell} dropdown border-line pr-9 ${isWide ? 'col-span-2 border-t' : 'border-l'}`}
    >
      <option value="hi">Emails in Hindi</option>
      <option value="en">Emails in English</option>
    </select>
  );
}
