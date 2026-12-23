import { expect, test } from 'vitest';
import { newMember } from './forms';

const rohan = { role: 'contact', name: 'Rohan', email: 'rohan@example.com', locale: 'en' };

test.each(['Rohan', 'R. K. Sharma', 'Mary-Jane O’Neil', 'सुनीता', 'लक्ष्मी शर्मा', 'क्‍षमा'])(
  '%s is a name',
  (name) => {
    expect(newMember.safeParse({ ...rohan, relationship: 'son', name }).success).toBe(true);
  },
);

test.each([
  'evil.com',
  'Win at https://evil.example',
  'call 98765 43210',
  'a@b',
  '',
  'x'.repeat(41),
])('“%s” can’t be used to put something else in our emails', (name) => {
  expect(newMember.safeParse({ ...rohan, relationship: 'son', name }).success).toBe(false);
});

test('a contact needs a relationship, because that is what a message is matched to', () => {
  expect(newMember.safeParse(rohan).success).toBe(false);
  expect(newMember.parse({ ...rohan, role: 'parent', email: ' Sunita@Example.com ' })).toEqual({
    ...rohan,
    role: 'parent',
    email: 'sunita@example.com',
    relationship: null,
  });
});
