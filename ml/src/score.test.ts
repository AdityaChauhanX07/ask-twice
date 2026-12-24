import type { Extraction } from '@ask-twice/core';
import { expect, test } from 'vitest';
import { score } from './score.ts';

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
    { label: asked, answer: { ...asked, route: 'none_needed' }, seconds: 1 },
    { label: asked, answer: asked, seconds: 1 },
    { label: harmless, answer: { ...harmless, route: 'guardian_review' }, seconds: 1 },
    { label: harmless, answer: harmless, seconds: 1 },
  ]);
  expect({ missedRequests, unneededChecks, route }).toEqual({
    missedRequests: 0.5,
    unneededChecks: 0.5,
    route: 0.5,
  });
});

test('a broken reply is wrong everywhere', () => {
  const scores = score([{ label: asked, answer: null, seconds: 2 }]);
  expect(scores).toMatchObject({ fields: 0, name: 0, route: 0, validJson: 0, p95Seconds: 2 });
});

test('spacing in a phone number is not a mistake', () => {
  const answer = { ...asked, destination: { kind: 'phone' as const, value: '5012345678' } };
  expect(score([{ label: asked, answer, seconds: 1 }]).destination).toBe(1);
});
