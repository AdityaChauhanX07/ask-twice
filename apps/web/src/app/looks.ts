import type { ReplyTemplate } from '@ask-twice/core';

/** Amber means wait and red means don't. There is no green: we never say a payment is safe. */
export const looks = {
  plain: 'bg-[#faf8f2]',
  hold: 'bg-hold',
  stop: 'bg-stop text-white',
};
export type Look = keyof typeof looks;

/** The colour a parent sees behind each of our replies. */
export const replyLooks: Record<ReplyTemplate | 'spoken_to', Look> = {
  pause: 'hold',
  resend: 'hold',
  denied: 'stop',
  scam: 'stop',
  unverified: 'stop',
  confirmed: 'plain',
  nothing_asked: 'plain',
  spoken_to: 'plain',
};
