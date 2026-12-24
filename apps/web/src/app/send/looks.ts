import type { ReplyTemplate } from '@ask-twice/core';

const wait = 'bg-hold';
const stop = 'bg-stop text-white';
// No green. We never tell anyone that a payment is safe.
const plain = 'border-2 border-ink';

/** How each reply to a parent looks on our pages. */
export const replyLooks: Record<ReplyTemplate | 'spoken_to', string> = {
  pause: wait,
  resend: wait,
  denied: stop,
  scam: stop,
  unverified: stop,
  confirmed: plain,
  nothing_asked: plain,
  spoken_to: plain,
};
