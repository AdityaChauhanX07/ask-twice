import type { Locale } from '@ask-twice/core';

const names: Record<Locale, string> = { en: '$ English', hi: '₹ हिन्दी' };

type Props = { shown: Locale; show: (locale: Locale) => void };

/** Switches the demo between the same scam in English and in Hindi. */
export function Editions({ shown, show }: Props) {
  return (
    <fieldset className="pointer-events-auto flex w-fit rounded-full border-2 border-ink bg-ground p-0.5 text-base">
      <legend className="sr-only">Language of the message</legend>
      {(['en', 'hi'] as const).map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === shown}
          onClick={() => show(locale)}
          className="min-h-9 cursor-pointer whitespace-nowrap rounded-full px-3.5 font-semibold aria-pressed:bg-ink aria-pressed:text-white"
        >
          {names[locale]}
        </button>
      ))}
    </fieldset>
  );
}
