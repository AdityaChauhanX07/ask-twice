import type { Extraction } from '@ask-twice/core';
import { expect, test } from 'vitest';
import { score } from './score.ts';

const text = 'Mummy, Rohan bol raha hun. 20000 bhejo 50123 45678 pe';

const asked: Extraction = {
  request_type: 'money',
  claimed_identity: { relationship: 'son', name: 'Rohan' },
  amount: 20000,
  currency: 'INR',
  destination: { kind: 'phone', value: '50123 45678' },
  signals: {
    new_number: false,
    urgency: false,
    secrecy: false,
    emotional_pressure: false,
    instructions_to_ai: false,
  },
  language: 'hinglish',
  route: 'trusted_contact',
};
const harmless: Extraction = {
  ...asked,
  request_type: 'none',
  amount: null,
  destination: { kind: 'none', value: null },
  route: 'none_needed',
};

test('counts a missed request and an unneeded check against the right messages', () => {
  const { missedRequests, unneededChecks, route } = score([
    { text, label: asked, answer: { ...asked, route: 'none_needed' }, seconds: 1 },
    { text, label: asked, answer: asked, seconds: 1 },
    { text, label: harmless, answer: { ...harmless, route: 'guardian_review' }, seconds: 1 },
    { text, label: harmless, answer: harmless, seconds: 1 },
  ]);
  expect({ missedRequests, unneededChecks, route }).toEqual({
    missedRequests: 0.5,
    unneededChecks: 0.5,
    route: 0.5,
  });
});

test('counts a needless check even when the rules cause it, not the model', () => {
  const otp = { text: '885421 is your OTP', label: harmless, answer: harmless, seconds: 1 };
  expect(score([otp])).toMatchObject({ decisions: 1, checkedAnyway: 1, unneededChecks: 0 });
});

test('a broken reply is wrong everywhere', () => {
  const scores = score([{ text, label: asked, answer: null, seconds: 2 }]);
  expect(scores).toMatchObject({ fields: 0, name: 0, route: 0, validJson: 0, p95Seconds: 2 });
});

test('spacing in a phone number is not a mistake', () => {
  const answer = { ...asked, destination: { kind: 'phone' as const, value: '5012345678' } };
  expect(score([{ text, label: asked, answer, seconds: 1 }]).destination).toBe(1);
});

test('judges the decision, not only the fields', () => {
  const from = (relationship: 'son' | 'spouse', name: string | null) => ({
    ...asked,
    claimed_identity: { relationship, name },
  });
  const { decisions, rightRelative, wrongRelative, calledHarmless } = score([
    { text, label: asked, answer: from('son', null), seconds: 1 },
    { text, label: asked, answer: from('spouse', null), seconds: 1 },
    // The policy notices the money words, so this goes to a guardian.
    { text, label: asked, answer: harmless, seconds: 1 },
    { text: 'Khana kha liya', label: harmless, answer: harmless, seconds: 1 },
  ]);
  expect({ decisions, rightRelative, wrongRelative, calledHarmless }).toEqual({
    decisions: 0.5,
    rightRelative: 1 / 3,
    wrongRelative: 1 / 3,
    calledHarmless: 0,
  });
});
