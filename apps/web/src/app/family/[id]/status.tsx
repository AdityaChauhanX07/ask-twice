import type { cases } from '@ask-twice/db';

const looks: Record<typeof cases.$inferSelect.state, string> = {
  guardian_review: 'bg-hold',
  denied: 'bg-stop text-white',
  unverified: 'bg-stop text-white',
  reading: 'border border-muted',
  checking: 'border border-muted',
  // Not green: they said they sent it, which doesn't make it a good idea to pay.
  confirmed: 'border border-muted',
  closed: 'border border-line text-muted',
};

export function Status({ state, children }: { state: keyof typeof looks; children: string }) {
  return (
    <span className={`inline-block rounded px-2 text-base font-semibold ${looks[state]}`}>
      {children}
    </span>
  );
}
