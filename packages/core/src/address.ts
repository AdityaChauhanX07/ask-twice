/**
 * The bare, lowercased address from a From or Reply-To header. Reads the last <...> group, since
 * the display name is free text and can hold a decoy: `"mom@gmail.com" <someone@else.com>`.
 */
export function bareAddress(header: string): string {
  const bracketed = header.match(/<([^<>]*)>\s*$/);
  return (bracketed?.[1] ?? header).trim().toLowerCase();
}
