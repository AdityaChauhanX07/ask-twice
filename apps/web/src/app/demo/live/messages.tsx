'use client';

import type { Locale } from '@ask-twice/core';
import { useState } from 'react';
import { control } from '../../control';
import { Editions } from '../../editions';
import { Submit } from '../../submit';
import { sendOwn, sendSample } from './actions';
import { liveSamples } from './samples';

/** What the visitor can send as Sunita. She gets our replies in the language of the message. */
export function Messages({ title, last }: { title: string; last: Locale }) {
  const [locale, setLocale] = useState(last);
  return (
    <>
      <div className="mt-12 mb-3.5 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <h2 className="subtitle">{title}</h2>
        <Editions shown={locale} show={setLocale} />
      </div>
      <ul className="border-ink border-t-2">
        {liveSamples[locale].map((sample) => (
          <li
            key={sample.id}
            className="grid items-center gap-x-10 gap-y-3 border-line border-b py-5 md:grid-cols-[13rem_minmax(0,1fr)_auto]"
          >
            <h3 className="font-semibold text-xl leading-tight tracking-tight md:self-start">
              {sample.title}
            </h3>
            <div className="max-w-2xl">
              <p lang={sample.lang}>{sample.text}</p>
              {sample.meaning && <p className="mt-1 text-base text-muted">{sample.meaning}</p>}
              {sample.picture && <p className="mt-1 text-base text-muted">Sent as a screenshot.</p>}
            </div>
            <form action={sendSample.bind(null, locale, sample.id)}>
              <Submit label={`Send “${sample.title}”`} busy="Sending…">
                Send it
              </Submit>
            </form>
          </li>
        ))}
      </ul>

      <form action={sendOwn.bind(null, locale)} className="mt-8 grid max-w-2xl gap-4">
        <label className="block font-semibold">
          Or write one yourself
          <textarea name="text" rows={3} maxLength={2000} className={control} />
        </label>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Submit busy="Sending…">Send it</Submit>
          <p className="text-base text-muted">Everything you send here is deleted after a day.</p>
        </div>
      </form>
    </>
  );
}
