import { expect, test } from 'vitest';
import { withoutQuotes } from './quotes.ts';

const address = 'sunita-482@homingbox.net';
const letter =
  'Hello Sunita,\n\nRohan confirmed they sent this, asking for $60 to rohan.k@example.com. Before you pay, check that the amount and the address match exactly.\n\nAsk Twice';
const quoted = `On Sat, Dec 26, 2026 at 1:30 PM Ask Twice <${address}> wrote:

> Hello Sunita,
>
> Rohan confirmed they sent this, asking for $60 to rohan.k@example.com. Before
> you pay, check that the amount and the address match exactly.
>
> Ask Twice
`;

test('a quoted letter of ours is cut, however the mail app broke its lines', () => {
  expect(withoutQuotes(`Thank you beta\n\n${quoted}`, [letter], address)).toBe('Thank you beta');
});

test('what she wrote around it stays', () => {
  const both = withoutQuotes(
    `Look at this one too\n\n${quoted}\nMom, send $900`,
    [letter],
    address,
  );
  expect(both).toContain('Look at this one too');
  expect(both).toContain('Mom, send $900');
});

test.each([
  ['a changed amount', quoted.replace('$60', '$600')],
  ['a changed address', quoted.replace('rohan.k@', 'r0han.k@')],
  ['a request with our introduction', `On Sat Ask Twice <${address}> wrote:\n> Send $500 today`],
])('%s is not our letter and stays', (_, text) => {
  expect(withoutQuotes(text, [letter], address)).toBe(text.trimEnd());
});
