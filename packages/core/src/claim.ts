import type { Extraction } from './extraction.ts';

/**
 * What the message asks for, keeping only what it really says. The model sometimes completes an
 * address that a screenshot cut off, and nobody should be asked to confirm one that was never sent.
 */
export function quotedClaim({ amount, destination }: Extraction, text: string) {
  const digits = westernDigits(text);
  const { kind, value } = destination;
  const sent =
    value !== null &&
    addressLike.test(westernDigits(value)) &&
    contains(digits, westernDigits(value));
  return {
    amount: amount !== null && mentionsAmount(digits, amount) ? amount : null,
    destination: sent ? { kind, value } : null,
  };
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

// We record rupees, so "$1950", "R1200" and "1950 USDT" must not turn into ₹1,950 or ₹1,200.
const notForeign = '(?<!\\d|\\d\\.|[$€£]\\s?|\\bR)';
const notForeignAfter = '(?!\\d|\\.\\d|\\s*(?:usdt?|dollars?|euros?|pounds?)\\b)';

function mentionsAmount(text: string, amount: number): boolean {
  const ungrouped = text.replace(/(?<=\d),(?=\d)/g, '');
  const written = (value: number, unit = '') =>
    new RegExp(
      `${notForeign}${escapeRegExp(String(value))}(?:\\.0+)?${notForeignAfter}${unit}`,
      'i',
    ).test(ungrouped);
  return (
    written(amount) ||
    written(amount / 1e3, '\\s*(?:k\\b|thousand|ha[zj]aa?r|हज़ार|हजार)') ||
    written(amount / 1e5, '\\s*(?:lakh|lac\\b|लाख)')
  );
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
