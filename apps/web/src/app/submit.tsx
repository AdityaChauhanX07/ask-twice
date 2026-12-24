'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

const looks = {
  main: 'rounded-lg bg-ink px-5 py-3 text-white',
  quiet: 'text-base text-muted underline',
};

/** Can't be pressed twice, which would set up two families or send two emails. */
export function Submit({
  look = 'main',
  label,
  busy,
  children,
}: {
  look?: keyof typeof looks;
  /** For screen readers, when several buttons on a page say the same thing. */
  label?: string;
  /** Shown while it is being sent, when that can take a while. */
  busy?: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      className={`cursor-pointer font-semibold disabled:opacity-50 ${looks[look]}`}
    >
      {pending && busy ? busy : children}
    </button>
  );
}
