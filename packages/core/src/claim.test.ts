import { expect, test } from 'vitest';
import { quotedClaim } from './claim.ts';
import type { Extraction } from './extraction.ts';

const claim = (text: string, amount: number | null, value: string | null) =>
  quotedClaim({ amount, destination: { kind: value ? 'upi' : 'none', value } } as Extraction, text);

test.each([
  ['Urgent 20000 bhejo rohan.k@examplebank pe', 'rohan.k@examplebank'],
  ['Send it to Rohan.K@examplebank.', 'rohan.k@examplebank'],
  ['Call +91 90000 00001', '9000000001'],
  ['Call 90000-00001', '9000000001'],
  ['खाता ०००१११२२२३३३', '000111222333'],
  ['Please remember: https://bank.example/kyc', 'https://bank.example/kyc'],
])('keeps a destination that is in "%s"', (text, value) => {
  expect(claim(text, null, value).destination).toEqual({ kind: 'upi', value });
});

test.each([
  ['completed by the model', 'bhejo rohan.k@exampleban', 'rohan.k@example.com'],
  ['cut short by the model', 'bhejo rohan.k@examplebank', 'rohan.k@example'],
  ['with a digit changed', 'Call 90000 00001', '9000000007'],
  ['never mentioned', 'bhejo jaldi', 'rohan.k@examplebank'],
  ['that isn’t one', 'wo 6 digit code bhej do', '6 digit code'],
])('drops a destination %s', (_, text, value) => {
  expect(claim(text, null, value).destination).toBeNull();
});

test.each([
  ['Urgent 20000 bhejo', 20000],
  ['₹20,000 please', 20000],
  ['Rs 1,50,000.00 only', 150000],
  ['मुझे २०००० भेज दो', 20000],
  ['20 hazaar chahiye', 20000],
  ['Rs.20000 bhejo', 20000],
  ['20k chahiye', 20000],
  ['1.5 lakh chahiye', 150000],
])('keeps an amount that is in "%s"', (text, amount) => {
  expect(claim(text, amount, null).amount).toBe(amount);
});

test.each([
  ['Urgent 20000 bhejo', 2000],
  ['Urgent 20000 bhejo', 200000],
  ['paise bhejo', 5000],
  ['help me pay $1950 pls', 1950],
  ['I need R1200 today', 1200],
  ['Send 500 USDT', 500],
])('from "%s", drops an amount of %d', (text, amount) => {
  expect(claim(text, amount, null).amount).toBeNull();
});
