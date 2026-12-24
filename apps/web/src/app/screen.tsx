import type { ReactNode } from 'react';
import { Header } from './frame';
import { type Look, looks } from './looks';

/** One answer that fills the whole screen, so that its colour is seen before a word is read. */
export function Screen({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <main className={`flex min-h-svh flex-col ${looks[look]}`}>
      <Header />
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pt-6 pb-10 md:pt-[9svh]">
        {children}
      </div>
    </main>
  );
}

export const ScreenTitle = ({ children }: { children: ReactNode }) => (
  <h1 className="text-balance font-semibold text-4xl leading-[1.08] tracking-tight md:text-5xl lang-hi:font-bold lang-hi:leading-tight lang-hi:tracking-normal">
    {children}
  </h1>
);
