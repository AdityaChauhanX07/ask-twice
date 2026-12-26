import { expect, test } from 'vitest';
import {
  locales,
  type ReplyTemplate,
  renderChange,
  renderCheck,
  renderInvite,
  renderReply,
  renderReview,
  templates,
} from './templates.ts';

const rohan = { by: 'Rohan', claimed: 'Rohan' };
const claim = { amount: 20_000, currency: 'INR', destination: 'rohan.k@examplebank' };
const nothing = { amount: null, currency: null, destination: null };

test('a yes names exactly what was confirmed', () => {
  const { text } = renderReply('confirmed', 'en', { ...rohan, ...claim });
  expect(text).toBe(
    'Rohan confirmed they sent this, asking for ₹20,000 to rohan.k@examplebank. Before you pay, check that the amount and the address match exactly.',
  );
});

test('a yes to a message we could not read an amount from sends the parent back to ask', () => {
  const { text } = renderReply('confirmed', 'en', { ...rohan, ...nothing });
  expect(text).toContain('ask them how much and where to');
});

test.each([
  [
    'an amount',
    { ...claim, destination: null },
    'asking for ₹20,000. Before you pay, check the amount and ask them where to send it.',
    'रकम मिला लें और उनसे पूछ लें कि पैसे कहां भेजने हैं।',
  ],
  [
    'an address',
    { ...claim, amount: null },
    'with the address rohan.k@examplebank. Before you pay anything, ask them how much.',
    'उनसे पूछ लें कि कितने भेजने हैं।',
  ],
])('a yes to only %s sends the parent back to ask for the rest', (_, known, en, hi) => {
  expect(renderReply('confirmed', 'en', { ...rohan, ...known }).text).toContain(en);
  expect(renderReply('confirmed', 'hi', { ...rohan, ...known }).text).toContain(hi);
});

test('the email to a relative keeps the amount and the address behind the sign-in', () => {
  const { text } = renderCheck('en', 'Rohan', {
    parent: 'Sunita',
    claimed: null,
    requestType: 'money',
    url: 'https://asktwice.example/check/token',
  });
  expect(text).toContain('Sunita got a message that says it is from you. It asks for money.');
  expect(text).toContain('https://asktwice.example/check/token');
});

test('someone else in the family is asked about the person named, not about themselves', () => {
  const email = renderCheck('en', 'Priya', {
    parent: 'Sunita',
    claimed: 'Rohan',
    requestType: 'money',
    url: 'https://asktwice.example/check/token',
  });
  expect(email.subject).toBe('Did Rohan send this to Sunita?');
  expect(email.text).toContain('We haven’t been able to confirm it with Rohan.');

  const answered = { by: 'Priya', claimed: 'Rohan', ...claim };
  expect(renderReply('denied', 'en', answered)).toMatchObject({
    subject: 'Don’t pay. Rohan did not send this',
    text: expect.stringContaining('Priya says Rohan did NOT send this.'),
  });
});

test('nothing we send calls a message or a payment safe', () => {
  const replies: ReplyTemplate[] = ['confirmed', 'denied', 'unverified', 'scam'];
  const wording = JSON.stringify([
    templates,
    locales.flatMap((locale) =>
      replies.flatMap((reply) => [
        renderReply(reply, locale, { ...rohan, ...claim }),
        renderReply(reply, locale, { by: 'Priya', claimed: 'Rohan', ...nothing }),
      ]),
    ),
    locales.flatMap((locale) => [
      renderReply('unverified', locale, { ...nothing, by: null, claimed: null }),
      renderReview(locale, 'Aditi', { parent: 'Sunita', url: 'https://asktwice.example/family' }),
      ...(['guardian', 'parent', 'contact'] as const).flatMap((role) => [
        renderInvite(locale, 'Rohan', {
          role,
          guardian: 'Aditi',
          parents: ['Sunita'],
          inboxAddress: 'sunita-482@homingbox.net',
          url: 'https://asktwice.example/join/token',
        }),
        ...(['member_added', 'member_removed', 'member_joined'] as const).map((what) =>
          renderChange(locale, 'Sunita', {
            what,
            by: 'Aditi',
            member: { name: 'Rohan', email: 'rohan@example.com', role },
          }),
        ),
      ]),
    ]),
  ]);
  expect(wording).not.toMatch(/\bsafe|\bgenuine|\blegit|सुरक्षित/i);
});
