import { westernDigits } from './claim.ts';
import type { contactRelationships, Extraction } from './extraction.ts';
import { sumsIn } from './money.ts';
import { softwareTalk, turnMarker } from './prompt.ts';
import type { TemplateName } from './templates.ts';

export type Contact = {
  id: string;
  name: string;
  relationship: (typeof contactRelationships)[number] | null;
  priority: number;
};

type Forwarded<C extends Contact> = {
  text: string;
  /** True when an attachment is something we can't read: a blurred photo, a PDF, a voice note. */
  partlyUnread: boolean;
  /** Agentboxd's labels on the message. */
  labels: string[];
  /** Null when no model gave a valid answer. */
  extraction: Extraction | null;
  /** Contacts who can answer a check today: active, with a passkey. */
  contacts: C[];
};

export type ReviewReason =
  | 'sender_unverified'
  | 'injection'
  | 'not_extracted'
  | 'unclear_request'
  | 'not_family'
  | 'no_match'
  | 'ambiguous_match';

export type Decision<C extends Contact = Contact> =
  /** `ask` starts with the person the message claims to be, then the others by priority. */
  | { route: 'trusted_contact'; ask: [C, ...C[]] }
  | { route: 'guardian_review'; reason: ReviewReason }
  | { route: 'none_needed' | 'unreadable'; reply: TemplateName };

const review = (reason: ReviewReason) => ({ route: 'guardian_review', reason }) as const;

/**
 * Decides what happens to a forwarded message. The model's answer is one input. When it conflicts
 * with anything else we know, the message goes to a person.
 */
export function decide<C extends Contact>(forwarded: Forwarded<C>): Decision<C> {
  const { text, partlyUnread, labels, extraction, contacts } = forwarded;
  const labelled = (...names: string[]) => names.some((name) => labels.includes(name));

  // These come before any closing reply. Otherwise a message that talks the model into "no request"
  // would get the parent told that nothing was asked.
  if (labelled('spf-fail', 'dmarc-fail')) return review('sender_unverified');
  if (labelled('ai:injection-risk', 'local:injection-risk')) return review('injection');
  if (turnMarker.test(text) || softwareTalk.test(text) || extraction?.signals.instructions_to_ai) {
    return review('injection');
  }

  if (text.trim() === '') return { route: 'unreadable', reply: 'resend' };
  if (!extraction) return review('not_extracted');

  if (extraction.request_type === 'none') {
    const asksAnyway =
      extraction.amount !== null ||
      extraction.destination.kind !== 'none' ||
      extraction.route === 'trusted_contact' ||
      extraction.route === 'guardian_review' ||
      looksLikeRequest(text);
    if (asksAnyway) return review('unclear_request');
    return partlyUnread || extraction.route === 'unreadable'
      ? { route: 'unreadable', reply: 'resend' }
      : { route: 'none_needed', reply: 'nothing_asked' };
  }

  const claimed = findClaimed(extraction.claimed_identity, contacts);
  if (typeof claimed === 'string') return review(claimed);

  const others = contacts
    .filter((contact) => contact.id !== claimed.id)
    .sort((a, b) => a.priority - b.priority);
  return { route: 'trusted_contact', ask: [claimed, ...others] };
}

function findClaimed<C extends Contact>(
  { relationship, name }: Extraction['claimed_identity'],
  contacts: C[],
): C | 'not_family' | 'no_match' | 'ambiguous_match' {
  if (relationship === 'bank' || relationship === 'police' || relationship === 'company') {
    return 'not_family';
  }
  const related = contacts.filter((contact) => contact.relationship === relationship);
  const named = contacts.filter((contact) => name !== null && sharesFirstName(name, contact.name));
  const both = related.filter((contact) => named.includes(contact));

  // A lone son is asked even if the message uses a name we don't have for him: families use
  // nicknames, and scammers guess. Either way he can say whether he sent it.
  if (both.length === 0 && related.length > 0 && named.length > 0) return 'ambiguous_match';
  const [match, second] = both.length > 0 ? both : [...related, ...named];
  if (!match) return 'no_match';
  return second ? 'ambiguous_match' : match;
}

function sharesFirstName(claimed: string, contact: string): boolean {
  const words = (name: string) => name.normalize('NFC').toLowerCase().trim().split(/\s+/);
  return words(claimed).includes(words(contact)[0] ?? '');
}

const moneyWords = [
  'money|cash\\w*|pay|paying|payments?|deposit|transfer|refund|fees?|loan|borrow|lend|rupees?|rupaye|pais[ae]',
  'e-?wallet|wallet|upi|paytm|gpay|phonepe|zelle|venmo|cash ?app|paypal|usdt|crypto|bitcoin',
  'gift ?cards?|vouchers?',
  'bills?|premium|recharge|emi|invoice|dollars?|dirhams?|usd|aed|gbp|eur|sar|cad|aud',
  'bank details|account (?:no|number|name|details)|a/c|ifsc|otp|pin|cvv|password|code',
];
const requestPatterns = [
  new RegExp(`\\b(?:${moneyWords.join('|')})\\b`, 'i'),
  /पैस|रुप|उधार|भुगतान|पेमेंट|रिचार्ज|डॉलर|खाता|बैंक|ओटीपी|पासवर्ड|कोड/,
  // A UPI ID is an email address without the dot: rohan.k@bank.
  /[\w.-]+@[a-z]{2,}\b(?![.-]\w)/i,
  /https?:\/\/|\bwww\.|\b(?:bit\.ly|wa\.me|t\.me)\//i,
  /\d\s*(?:\/-|rs\b|k\b|ha[zj]aa?r\b|lakhs?\b|हज़ार|हजार|लाख)/i,
  /\d{3}[^.!?।\n]*(?:\bbhej|\bsend\b|भेज)/i,
  /(?:\bbhej|\bsend\b|भेज)[^.!?।\n]*\d{3}/i,
];

/**
 * A crude second opinion for when the model sees no request. Being wrong costs a guardian a look.
 * Missing one could cost the parent their money.
 */
export function looksLikeRequest(text: string): boolean {
  const digits = westernDigits(text);
  return (
    requestPatterns.some((pattern) => pattern.test(digits)) ||
    sumsIn(digits).some(({ currency }) => currency)
  );
}

export type Answer = { contactId: string; answer: 'yes' | 'no' | 'not_sure' };

/**
 * Where a case stands given the answers so far. Anyone we asked can say no, but only the person the
 * message claims to be can say yes: a sister can't vouch for what her brother sent.
 */
export function settle(answers: Answer[], claimedId: string): 'confirmed' | 'denied' | 'waiting' {
  if (answers.some(({ answer }) => answer === 'no')) return 'denied';
  const confirmed = answers.some(
    ({ answer, contactId }) => answer === 'yes' && contactId === claimedId,
  );
  return confirmed ? 'confirmed' : 'waiting';
}
