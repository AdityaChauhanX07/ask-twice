import { expect, test } from 'vitest';
import {
  locales,
  renderChange,
  renderCheck,
  renderInvite,
  renderReview,
  renderScam,
  renderUnverified,
  renderVerdict,
  templates,
} from './templates.ts';

const rohan = { relative: 'Rohan', claimed: 'Rohan' };
const claim = { amountPaise: 2_000_000, destination: 'rohan.k@examplebank' };
const nothing = { amountPaise: null, destination: null };

test('a yes names exactly what was confirmed', () => {
  const { text } = renderVerdict('confirmed', 'en', 'Sunita', { ...rohan, ...claim });
  expect(text).toBe(
    'Hello Sunita,\n\nRohan confirmed they sent this, asking for ₹20,000 to rohan.k@examplebank. Before you pay, check that the amount and the address match exactly.\n\nAsk Twice',
  );
});

test('a yes to a message we could not read an amount from sends the parent back to ask', () => {
  const { text } = renderVerdict('confirmed', 'en', 'Sunita', { ...rohan, ...nothing });
  expect(text).toContain('ask them how much and where to');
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

  const verdict = { relative: 'Priya', claimed: 'Rohan', ...claim };
  expect(renderVerdict('denied', 'en', 'Sunita', verdict)).toMatchObject({
    subject: 'Don’t pay. Rohan did not send this',
    text: expect.stringContaining('Priya says Rohan did NOT send this.'),
  });
});

test('nothing we send calls a message or a payment safe', () => {
  const wording = JSON.stringify([
    templates,
    locales.flatMap((locale) =>
      [claim, nothing].flatMap((facts) => [
        renderVerdict('confirmed', locale, 'Sunita', { ...rohan, ...facts }),
        renderVerdict('denied', locale, 'Sunita', { ...rohan, ...facts }),
      ]),
    ),
    locales.flatMap((locale) => [
      renderUnverified(locale, 'Sunita', 'Rohan'),
      renderUnverified(locale, 'Sunita', null),
      renderReview(locale, 'Aditi', { parent: 'Sunita', url: 'https://asktwice.example/family' }),
      renderScam(locale, 'Sunita', 'Aditi'),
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
