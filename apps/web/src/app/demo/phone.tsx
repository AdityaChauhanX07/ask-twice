import type { ReactNode } from 'react';

const looks = {
  plain: 'bg-[#faf8f2]',
  hold: 'bg-hold',
  stop: 'bg-stop text-white',
  wallpaper: 'bg-[#c9d3cf]',
};
export type PhoneLook = keyof typeof looks;

type Props = { owner: string; time: string; look: PhoneLook; lang?: string; children: ReactNode };

export function Phone({ owner, time, look, lang, children }: Props) {
  return (
    <div
      lang={lang}
      className={`flex h-160 w-75 max-md:h-136 flex-col overflow-hidden rounded-[2.5rem] border-3 border-ink text-[1.0625rem] leading-snug transition-colors duration-300 ${looks[look]}`}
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
