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

const person = { name: personName, email, locale };

export const newFamily = z.object({
  parent: z.object(person),
  // Their address is the one they sign in with.
  guardian: z.object({ name: personName, locale, relationship }),
  contacts: z.array(z.object({ ...person, relationship })).max(2),
});
export type NewFamily = z.infer<typeof newFamily>;

export const newMember = z.discriminatedUnion('role', [
  z.object({ role: z.literal('contact'), relationship, ...person }),
  z.object({
    role: z.enum(['parent', 'guardian']),
    relationship: z.null().default(null),
    ...person,
  }),
]);
