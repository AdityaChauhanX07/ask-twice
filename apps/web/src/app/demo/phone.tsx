import type { ReactNode } from 'react';
import { type Look, looks } from '../looks';

const phoneLooks = { ...looks, wallpaper: 'bg-[#c9d3cf]' };
export type PhoneLook = Look | 'wallpaper';

type Props = {
  owner: string;
  time: ReactNode;
  look: PhoneLook;
  lang?: string;
  /** On a real phone, only as tall as what's on it. */
  fits?: boolean;
  children: ReactNode;
};

export function Phone({ owner, time, look, lang, fits, children }: Props) {
  return (
    <div
      lang={lang}
      className={`flex h-160 w-75 flex-col ${fits ? 'max-md:h-auto max-md:min-h-60' : 'max-md:h-136'} overflow-hidden rounded-[2.5rem] border-3 border-ink text-[1.0625rem] leading-snug transition-colors duration-300 ${phoneLooks[look]}`}
    >
      <p className="flex justify-between px-6.5 pt-3 font-semibold text-sm tabular-nums">
        {time}
        <span className="font-normal">{owner}</span>
      </p>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5.5 pt-4 pb-5.5">
        {children}
      </div>
    </div>
  );
}

export const PhoneTitle = ({
  large = false,
  children,
}: {
  large?: boolean;
  children: ReactNode;
}) => (
  <h2
    className={`text-balance font-semibold tracking-tight lang-hi:font-bold lang-hi:tracking-normal ${large ? 'text-[2.1rem] leading-[1.24]' : 'text-[1.7rem] leading-tight'}`}
  >
    {children}
  </h2>
);
