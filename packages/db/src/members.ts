import { and, eq, isNotNull } from 'drizzle-orm';
import { members } from './schema.ts';

/** Contacts who can answer a check: active, with the passkey they joined with. */
export const canAnswer = (familyId: string) =>
  and(
    eq(members.familyId, familyId),
    eq(members.role, 'contact'),
    eq(members.status, 'active'),
    isNotNull(members.passkeyId),
  );
