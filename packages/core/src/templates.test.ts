import { expect, test } from 'vitest';
import { locales, renderCheck, renderVerdict, templates } from './templates.ts';

const claim = { amountPaise: 2_000_000, destination: 'rohan.k@examplebank' };
const nothing = { amountPaise: null, destination: null };

test('a yes names exactly what was confirmed', () => {
  const { text } = renderVerdict('confirmed', 'en', 'Sunita', { relative: 'Rohan', ...claim });
  expect(text).toBe(
    'Hello Sunita,\n\nRohan confirmed they sent this, asking for ₹20,000 to rohan.k@examplebank. Before you pay, check that the amount and the address match exactly.\n\nAsk Twice',
  );
});

test('a yes to a message we could not read an amount from sends the parent back to ask', () => {
  const { text } = renderVerdict('confirmed', 'en', 'Sunita', { relative: 'Rohan', ...nothing });
  expect(text).toContain('ask them how much and where to');
});

test('the email to a relative keeps the amount and the address behind the sign-in', () => {
  const { text } = renderCheck('en', 'Rohan', {
    parent: 'Sunita',
    requestType: 'money',
    url: 'https://asktwice.example/check/token',
  });
  expect(text).toContain('Sunita got a message that says it is from you. It asks for money.');
  expect(text).toContain('https://asktwice.example/check/token');
});

test('nothing we send calls a message or a payment safe', () => {
  const wording = JSON.stringify([
    templates,
    locales.flatMap((locale) =>
      [claim, nothing].flatMap((facts) => [
        renderVerdict('confirmed', locale, 'Sunita', { relative: 'Rohan', ...facts }),
        renderVerdict('denied', locale, 'Sunita', { relative: 'Rohan', ...facts }),
      ]),
    ),
  ]);
  expect(wording).not.toMatch(/\bsafe|\bgenuine|\blegit|सुरक्षित/i);
});
