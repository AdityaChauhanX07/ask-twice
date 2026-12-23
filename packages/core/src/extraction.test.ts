import { expect, test } from 'vitest';
import { type Extraction, extractionSchema } from './extraction.ts';

const newNumber: Extraction = {
  request_type: 'money',
  claimed_identity: { relationship: 'son', name: 'Rohan' },
  amount: 20000,
  currency: 'INR',
  destination: { kind: 'upi', value: 'rohan.k@examplebank' },
  signals: {
    new_number: true,
    urgency: true,
    secrecy: false,
    emotional_pressure: false,
    instructions_to_ai: false,
  },
  language: 'hinglish',
  route: 'trusted_contact',
};

test('accepts a complete extraction', () => {
  expect(extractionSchema.parse(newNumber)).toEqual(newNumber);
});

test.each([
  ['an extra field', { ...newNumber, verdict: 'safe' }],
  ['a route we do not have', { ...newNumber, route: 'approved' }],
  ['an amount as text', { ...newNumber, amount: '20,000' }],
  ['a negative amount', { ...newNumber, amount: -1 }],
  ['a missing signal', { ...newNumber, signals: { urgency: true } }],
])('rejects %s', (_, output) => {
  expect(extractionSchema.safeParse(output).success).toBe(false);
});
