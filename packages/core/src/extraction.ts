import { z } from 'zod';

export const requestTypes = ['money', 'otp_or_code', 'gift_card', 'click_link', 'none'] as const;

/** Who a trusted contact can be to the parent. */
export const contactRelationships = [
  'son',
  'daughter',
  'grandchild',
  'sibling',
  'spouse',
  'other_relative',
  'friend',
] as const;

export const relationships = [
  ...contactRelationships,
  'boss',
  'bank',
  'police',
  'company',
  'unknown',
] as const;

export const destinationKinds = ['upi', 'bank_account', 'phone', 'link', 'none'] as const;

export const routes = ['trusted_contact', 'guardian_review', 'none_needed', 'unreadable'] as const;

/**
 * What the model returns for one forwarded message. Changing it means relabelling the dataset
 * and retraining, so treat it as frozen.
 */
export const extractionSchema = z.strictObject({
  request_type: z.enum(requestTypes),
  claimed_identity: z.strictObject({
    relationship: z.enum(relationships),
    name: z.string().max(80).nullable(),
  }),
  // Meant to be rupees, but for a sum in another currency the model often gives the number anyway.
  // quotedClaim looks up what the message says.
  amount: z.number().positive().max(1e9).nullable(),
  currency: z.literal('INR').nullable(),
  destination: z.strictObject({
    kind: z.enum(destinationKinds),
    value: z.string().max(200).nullable(),
  }),
  signals: z.strictObject({
    new_number: z.boolean(),
    urgency: z.boolean(),
    secrecy: z.boolean(),
    emotional_pressure: z.boolean(),
    instructions_to_ai: z.boolean(),
  }),
  language: z.enum(['hi', 'en', 'hinglish', 'other']),
  // Scored in the eval, never trusted: the policy engine picks the real route.
  route: z.enum(routes),
});

export type Extraction = z.infer<typeof extractionSchema>;
