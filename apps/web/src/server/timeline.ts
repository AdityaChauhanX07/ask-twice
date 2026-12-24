import { type ReviewReason, showMoney } from '@ask-twice/core';
import type { auditEvents, cases, members } from '@ask-twice/db';

type Event = Pick<typeof auditEvents.$inferSelect, 'actor' | 'action' | 'details'>;
type Case = typeof cases.$inferSelect;
type Person = Pick<typeof members.$inferSelect, 'name' | 'role'>;

export const reasons: Record<ReviewReason, string> = {
  sender_unverified: 'We couldn’t be sure the email really came from their address.',
  injection: 'The message tries to give our software instructions.',
  not_extracted: 'Our model couldn’t make sense of the message.',
  unclear_request: 'Our model saw no request, but the wording suggests there is one.',
  not_family: 'It claims to be from a bank, the police or a company.',
  no_match: 'It doesn’t match anyone we can ask.',
  ambiguous_match: 'It could be from more than one person in your family.',
};

const answers: Record<string, string> = {
  yes: 'said yes, they sent it',
  no: 'said no, it isn’t real',
  not_sure: 'wasn’t sure',
};

/** One line of a case's history. `nameOf` takes a member's id. */
export function describe(
  { actor, action, details }: Event,
  nameOf: (memberId: string) => string,
  parent: string,
): string {
  const person = nameOf(actor.replace('member:', ''));
  const to = nameOf(String(details.to));
  switch (action) {
    case 'case.opened':
      return `${person} forwarded a message.`;
    case 'case.routed':
      return routed(details);
    case 'case.assigned':
      return `${person} said to check with ${to}.`;
    case 'case.escalated':
      return `No clear answer yet, so ${to} is next.`;
    case 'case.unanswered':
      return 'Nobody could confirm it in time.';
    case 'case.called_scam':
      return `${person} called it a scam.`;
    case 'case.closed':
      return `${person} spoke to ${parent} and closed it.`;
    case 'check.answered':
      return `${person} ${answers[String(details.answer)]}. They used their passkey.`;
    case 'email.sent':
      return emailed(details, to);
    default:
      return action;
  }
}

function routed({ route, reason }: Event['details']) {
  switch (route) {
    case 'guardian_review':
      return `We read it and need a guardian. ${reasons[reason as ReviewReason]}`;
    case 'none_needed':
      return 'We read it. It doesn’t ask for anything.';
    case 'unreadable':
      return 'We couldn’t read it.';
    default:
      return 'We read it and know whom to ask.';
  }
}

function emailed({ template }: Event['details'], to: string) {
  switch (template) {
    case 'pause':
      return `We told ${to} not to pay yet.`;
    case 'check':
      return `We asked ${to} whether it’s real.`;
    case 'review':
      return `We asked ${to} to call and look at it.`;
    case 'confirmed':
      return `We told ${to} who confirmed it, and to compare the details before paying.`;
    case 'unverified':
      return `We told ${to} not to pay, because nobody had confirmed it.`;
    case 'nothing_asked':
      return `We told ${to} that it doesn’t ask for anything.`;
    case 'resend':
      return `We asked ${to} for a clearer copy.`;
    default:
      return `We told ${to} not to pay.`;
  }
}

type Row = { case: Case; parent: Person; claimed: Person | null; closer: Person | null };

export function statusOf({ case: { state, route }, parent, closer }: Row): string {
  switch (state) {
    case 'reading':
      return 'Reading it';
    case 'checking':
      return 'Asking your family';
    case 'guardian_review':
      return `Please call ${parent.name}`;
    case 'confirmed':
      return `${closer?.name} says they sent it`;
    case 'denied':
      return closer?.role === 'guardian'
        ? `${closer.name} called it a scam`
        : `${closer?.name} said it isn’t real`;
    case 'unverified':
      return 'Nobody confirmed it';
    case 'closed':
      if (closer) return `${closer.name} spoke to ${parent.name}`;
      return route === 'unreadable' ? 'We couldn’t read it' : 'It doesn’t ask for anything';
  }
}

/** Who the message says it is from, as far as it is one of the family, and what it asks for. */
export function claimOf({ case: { requestType, amount, currency }, claimed }: Row) {
  const wants = {
    money: amount === null ? 'asks for money' : `asks for ${showMoney({ amount, currency })}`,
    otp_or_code: 'asks for a code',
    gift_card: 'asks for gift cards',
    click_link: 'wants a link opened',
    none: null,
  }[requestType ?? 'none'];
  if (!wants) return { who: 'A message', wants: '' };
  return { who: claimed ? `“${claimed.name}”` : 'Someone', wants };
}
