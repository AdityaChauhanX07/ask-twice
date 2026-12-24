import { extractionSchema, quotedClaim } from '@ask-twice/core';
import { expect, test } from 'vitest';
import { fill } from './fill.ts';
import { type Message, readMessages, type Split } from './messages.ts';
import { garbled, lowercase, retype } from './noise.ts';
import { seeded } from './random.ts';

const splits: Split[] = ['train', 'validation', 'adversarial', 'final'];
const all = splits.flatMap(readMessages);

function message(row: Partial<Message>): Message {
  return {
    family: 'family-money/test',
    language: 'hinglish',
    request: 'money',
    sender: 'unknown',
    text: '{amount} bhejo',
    signals: {
      new_number: false,
      urgency: false,
      secrecy: false,
      emotional_pressure: false,
      instructions_to_ai: false,
    },
    ...row,
  };
}

test.each(splits)('every label in %s can be read off its text', (split) => {
  for (const written of readMessages(split)) {
    for (let seed = 0; seed < 5; seed++) {
      const random = seeded(seed);
      const { text, label } = lowercase(fill(retype(written, random), random, false));
      expect(extractionSchema.parse(label)).toEqual(label);
      const { money, destination } = quotedClaim(label, text);
      if (label.amount !== null) {
        expect({ text, amount: money?.amount }).toEqual({ text, amount: label.amount });
      }
      expect({ text, value: destination?.value ?? null }).toEqual({
        text,
        value: label.destination.value,
      });
      if (label.claimed_identity.name) expect(text).toContain(label.claimed_identity.name);
    }
  }
});

test('a message calls its sender a son or daughter only if its words show which', () => {
  const gendered = (text: string) => /\[[^|\]]*\|[^|\]]*\]/.test(text);
  for (const { sender, text } of all) {
    if (sender === 'child') expect(text).toSatisfy(gendered);
    if (sender === 'unknown') expect(text).not.toSatisfy(gendered);
  }
});

test('no kind of message is in two splits', () => {
  const families = splits.map((split) => new Set(readMessages(split).map((m) => m.family)));
  expect(new Set(families.flatMap((set) => [...set])).size).toBe(
    families.reduce((sum, set) => sum + set.size, 0),
  );
});

test.each<[string, Partial<Message>, string]>([
  ['a relative', { sender: 'sibling' }, 'trusted_contact'],
  ['only a name', { text: '{name} hun, {amount} bhejo' }, 'trusted_contact'],
  ['nobody in particular', {}, 'guardian_review'],
  ['a bank', { sender: 'bank' }, 'guardian_review'],
  ['a relative who asks for nothing', { sender: 'child', request: 'none' }, 'none_needed'],
])('routes a message from %s', (_, row, route) => {
  expect(fill(message(row), seeded(1), false).label.route).toBe(route);
});

test('sends a "new number" opener and anything aimed at the software to a guardian', () => {
  const { signals } = message({});
  const routeWith = (signal: object) =>
    fill(message({ request: 'none', signals: { ...signals, ...signal } }), seeded(1), false).label
      .route;
  expect(routeWith({ new_number: true })).toBe('guardian_review');
  expect(routeWith({ instructions_to_ai: true })).toBe('guardian_review');
});

test('garbled text is labelled unreadable', () => {
  const { text, label } = garbled('Mummy 20000 bhejo rohan.k@examplebank pe jaldi', seeded(3));
  expect(text).not.toContain('20000');
  expect(label).toMatchObject({ route: 'unreadable', language: 'other', amount: null });
});
