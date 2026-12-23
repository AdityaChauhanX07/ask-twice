import { contactRelationships, locales } from '@ask-twice/core';
import { z } from 'zod';

// Names go into emails to people who haven't met us yet. A dot inside a word would let someone
// put a link there, so only initials like "R. K. Sharma" may have one.
const personName = z
  .string()
  .trim()
  .max(40)
  .regex(/^(?:\p{L}|\p{M}|\p{Join_Control}|['’ -]|\.(?= |$))+$/u);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const locale = z.enum(locales);
const relationship = z.enum(contactRelationships);

export const newFamily = z
  .object({
    guardianName: personName,
    guardianLocale: locale,
    relationship,
    parentName: personName,
    parentEmail: email,
    parentLocale: locale,
  })
  .transform((form) => ({
    guardian: {
      name: form.guardianName,
      locale: form.guardianLocale,
      relationship: form.relationship,
    },
    parent: { name: form.parentName, email: form.parentEmail, locale: form.parentLocale },
  }));

const person = { name: personName, email, locale };

export const newMember = z.discriminatedUnion('role', [
  z.object({ role: z.literal('contact'), relationship, ...person }),
  z.object({
    role: z.enum(['parent', 'guardian']),
    relationship: z.null().default(null),
    ...person,
  }),
]);
