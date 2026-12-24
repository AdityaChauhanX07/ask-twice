import { expect, test } from 'vitest';
import { showMoney, sumsIn } from './money.ts';

test.each([
  ['Rs.20000 bhejo', '₹20,000'],
  ['₹20,000/- only', '₹20,000'],
  ['1.5 lakh chahiye', '₹1,50,000'],
  ['20000 रुपये भेज दो', '₹20,000'],
  ['can you Zelle me $1,250.50', '$1,250.50'],
  ['500$ now', '$500'],
  ['bail is $4k', '$4,000'],
  ['C$300 for the hotel', 'CA$300'],
  ['forty? no, 50 quid', '£50'],
  ['1.450,00 € bitte', '€1,450'],
  ['AED 2,000 for the visa', 'AED\u00a02,000'],
  ['I need R1200 today', 'ZAR\u00a01,200'],
  ['20k chahiye', '20,000'],
])('reads "%s"', (text, shown) => {
  expect(sumsIn(text).map(showMoney)).toEqual([shown]);
});

test('a word that only starts like a currency isn’t one', () => {
  expect(sumsIn('RSVP 5 rsvps, 20 hours 30')).toEqual([
    { amount: 5, currency: null },
    { amount: 20, currency: null },
    { amount: 30, currency: null },
  ]);
});

test('reads two sums apart', () => {
  expect(sumsIn('$500 now and £300 later')).toEqual([
    { amount: 500, currency: 'USD' },
    { amount: 300, currency: 'GBP' },
  ]);
});
