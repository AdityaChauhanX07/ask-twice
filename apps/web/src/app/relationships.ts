import type { contactRelationships } from '@ask-twice/core';

export const relationshipNames: Record<(typeof contactRelationships)[number], string> = {
  son: 'Son',
  daughter: 'Daughter',
  grandchild: 'Grandchild',
  sibling: 'Brother or sister',
  spouse: 'Husband or wife',
  other_relative: 'Another relative',
  friend: 'Friend',
};
