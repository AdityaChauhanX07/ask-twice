import { expect, test } from 'vitest';
import { quotedClaim } from './claim.ts';
import type { Extraction } from './extraction.ts';
import { showMoney } from './money.ts';

const quoted = (text: string, extraction: Partial<Extraction>) =>
  quotedClaim(
    {
      request_type: 'money',
      amount: null,
      destination: { kind: 'none', value: null },
      ...extraction,
    } as Extraction,
    text,
  );
const sentTo = (text: string, value: string) =>
  quoted(text, { destination: { kind: 'upi', value } }).destination;
const shownMoney = (text: string, extraction: Partial<Extraction> = {}) => {
  const { money } = quoted(text, extraction);
  return money && showMoney(money);
};

test.each([
  ['Urgent 20000 bhejo rohan.k@examplebank pe', 'rohan.k@examplebank'],
  ['Send it to Rohan.K@examplebank.', 'rohan.k@examplebank'],
  ['Call +91 90000 00001', '9000000001'],
  ['Call 90000-00001', '9000000001'],
  ['खाता ०००१११२२२३३३', '000111222333'],
  ['Please remember: https://bank.example/kyc', 'https://bank.example/kyc'],
])('keeps a destination that is in "%s"', (text, value) => {
  expect(sentTo(text, value)).toEqual({ kind: 'upi', value });
});

test.each([
  ['completed by the model', 'bhejo rohan.k@exampleban', 'rohan.k@example.com'],
  ['cut short by the model', 'bhejo rohan.k@examplebank', 'rohan.k@example'],
  ['with a digit changed', 'Call 90000 00001', '9000000007'],
  ['never mentioned', 'bhejo jaldi', 'rohan.k@examplebank'],
  ['that isn’t one', 'wo 6 digit code bhej do', '6 digit code'],
])('drops a destination %s', (_, text, value) => {
  expect(sentTo(text, value)).toBeNull();
});

test.each([
  ['₹20,000 please', 20000, '₹20,000'],
  ['Rs 1,50,000.00 only', 150000, '₹1,50,000'],
  ['20 hazaar chahiye', 20000, '₹20,000'],
  ['Urgent 20000 bhejo', 20000, '20,000'],
  ['मुझे २०००० भेज दो', 20000, '20,000'],
  ['Hey mum, need £350 for rent', 350, '£350'],
  ['Send ₦80,000 to this Opay', 80000, 'NGN\u00a080,000'],
  ['Kannst du 1.450 Euro überweisen?', 1450, '€1,450'],
])('from "%s", keeps the amount in its own currency', (text, amount, shown) => {
  expect(shownMoney(text, { amount })).toBe(shown);
});

test('an amount for a UPI ID is in rupees even if the message doesn’t say so', () => {
  const destination = { kind: 'upi', value: 'rohan.k@examplebank' } as const;
  expect(shownMoney('20,000 rohan.k@examplebank pe', { amount: 20000, destination })).toBe(
    '₹20,000',
  );
});

test.each([
  ['Urgent 20000 bhejo', 2000],
  ['Urgent 20000 bhejo', 200000],
  ['paise bhejo', 5000],
  ['Send 500 USDT', 500],
])('from "%s", drops an amount of %d', (text, amount) => {
  expect(shownMoney(text, { amount })).toBeNull();
});

test('finds a foreign sum that the model left out, if there is only one', () => {
  expect(shownMoney('Can you send $500? I’ll pay the $500 back tonight')).toBe('$500');
  expect(shownMoney('Send $500, or £400 if that’s easier')).toBeNull();
  expect(shownMoney('Send ₹500')).toBeNull();
  expect(shownMoney('I won $500, see this link', { request_type: 'click_link' })).toBeNull();
});
