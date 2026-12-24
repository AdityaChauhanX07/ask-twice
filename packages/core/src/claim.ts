import type { Extraction } from './extraction.ts';
import { type Money, sumsIn } from './money.ts';

/**
 * What the message asks for, keeping only what it really says. The model sometimes completes an
 * address that a screenshot cut off, and nobody should be asked to confirm one that was never sent.
 */
export function quotedClaim(extraction: Extraction, text: string) {
  const digits = westernDigits(text);
  const { kind, value } = extraction.destination;
  const sent =
    value !== null &&
    addressLike.test(westernDigits(value)) &&
    contains(digits, westernDigits(value));
  return {
    money: quotedMoney(extraction, digits),
    destination: sent ? { kind, value } : null,
  };
}

function quotedMoney(
  { amount, request_type, destination }: Extraction,
  text: string,
): Money | null {
  const sums = sumsIn(text);
  if (amount !== null) {
    const same = sums.filter((sum) => sum.amount === amount);
    const quoted = same.find((sum) => sum.currency) ?? same[0];
    // UPI only moves rupees, so there the message doesn't have to say so.
    if (quoted && !quoted.currency && destination.kind === 'upi') {
      return { ...quoted, currency: 'INR' };
    }
    return quoted ?? null;
  }
  // The model was only taught rupees and usually leaves other currencies out. If the message names
  // one such sum, that's the one it asks for.
  if (request_type !== 'money' && request_type !== 'gift_card') return null;
  const [foreign, ...others] = sums.filter(({ currency }) => currency && currency !== 'INR');
  const isOnlyOne = others.every(
    (sum) => sum.amount === foreign?.amount && sum.currency === foreign.currency,
  );
  return foreign && isOnlyOne ? foreign : null;
}

// A UPI ID, a link, or a phone or account number. The model has also answered "6 digit code".
const addressLike = /@|\w\.\w|(?:\d[ -]?){6}/;

export function westernDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
}

// A whole word, so "rohan.k@example" doesn't pass for "rohan.k@examplebank". Account and phone
// numbers may be written in groups, and with or without the country code.
function contains(text: string, value: string): boolean {
  const compact = value.replace(/[ -]/g, '');
  if (compact === '') return false;
  const spaced = [...compact].map(escapeRegExp).join('[ -]?');
  return new RegExp(`(?<![\\w.@])(?:\\+?91[ -]?)?${spaced}(?![\\w@]|[.-]\\w)`, 'i').test(text);
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
