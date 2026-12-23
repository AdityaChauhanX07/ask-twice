import type { Extraction } from './extraction.ts';

/**
 * What the message asks for, keeping only what it really says. The model sometimes completes an
 * address that a screenshot cut off, and nobody should be asked to confirm one that was never sent.
 */
export function quotedClaim({ amount, destination }: Extraction, text: string) {
  const digits = westernDigits(text);
  const { kind, value } = destination;
  const sent = value !== null && contains(digits, westernDigits(value));
  return {
    amount: amount !== null && mentionsAmount(digits, amount) ? amount : null,
    destination: sent ? { kind, value } : null,
  };
}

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

function mentionsAmount(text: string, amount: number): boolean {
  const written = (value: number, unit = '') =>
    new RegExp(
      `(?<![\\d.])${escapeRegExp(String(value))}(?:\\.0+)?(?![\\d]|\\.\\d)${unit}`,
      'i',
    ).test(text.replace(/(?<=\d),(?=\d)/g, ''));
  return (
    written(amount) ||
    written(amount / 1e3, '\\s*(?:k\\b|thousand|ha[zj]aa?r|हज़ार|हजार)') ||
    written(amount / 1e5, '\\s*(?:lakh|lac\\b|लाख)')
  );
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
