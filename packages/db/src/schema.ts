import {
  contactRelationships,
  destinationKinds,
  locales,
  type OutboundTemplate,
  requestTypes,
  routes,
} from '@ask-twice/core';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const locale = pgEnum('locale', locales);
export const memberRole = pgEnum('member_role', ['guardian', 'parent', 'contact']);
export const contactRelationship = pgEnum('contact_relationship', contactRelationships);
export const memberStatus = pgEnum('member_status', ['invited', 'active', 'removed']);
export const requestType = pgEnum('request_type', requestTypes);
export const destinationKind = pgEnum('destination_kind', destinationKinds);
export const caseRoute = pgEnum('case_route', routes);
export const caseState = pgEnum('case_state', [
  'reading',
  'checking',
  'guardian_review',
  'confirmed',
  'denied',
  'unverified',
  'closed',
]);
export const checkAnswer = pgEnum('check_answer', ['yes', 'no', 'not_sure']);
export const outboundStatus = pgEnum('outbound_status', ['queued', 'sent']);

export const users = pgTable('users', {
  id: id(),
  ssoSub: text().notNull().unique('users_sso_sub_key'),
  email: text().notNull(),
  locale: locale().notNull().default('en'),
  createdAt: createdAt(),
});

/** Which session each use of a passkey belongs to. */
export const passkeyUses = pgTable(
  'passkey_uses',
  {
    passkeyId: text().notNull(),
    usedAt: timestamp({ withTimezone: true }).notNull(),
    // SHA-256 of the session's ID token.
    session: bytea().notNull().unique('passkey_uses_session_key'),
    // Two sessions claimed the same use, so neither can be trusted.
    contested: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.passkeyId, t.usedAt] })],
);

export const families = pgTable(
  'families',
  {
    id: id(),
    name: text().notNull(),
    agentboxdInboxId: text().notNull(),
    inboxAddress: text().notNull(),
    // A visitor's demo family. They all send from one inbox, because our Agentboxd plan has ten.
    // Mail that arrives there is ignored, and the family is deleted after a day.
    isSandbox: boolean().notNull().default(false),
    createdAt: createdAt(),
    // A guardian deleted it. The worker removes the inbox and what's left here a day later.
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex('families_agentboxd_inbox_id_key')
      .on(t.agentboxdInboxId)
      .where(sql`not ${t.isSandbox}`),
    uniqueIndex('families_inbox_address_key').on(t.inboxAddress).where(sql`not ${t.isSandbox}`),
  ],
);

export const members = pgTable(
  'members',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    // Set when they accept an invite. Parents never need an account.
    userId: uuid().references(() => users.id),
    // The passkey they joined with. SSOJet lets anyone who can read their email add another, and
    // anyone can invite them to another family, so only this one counts, and only here.
    passkeyId: text(),
    role: memberRole().notNull(),
    name: text().notNull(),
    relationship: contactRelationship(),
    email: text().notNull(),
    locale: locale().notNull().default('en'),
    // Contacts are asked in ascending order.
    priority: integer().notNull().default(1),
    status: memberStatus().notNull().default('invited'),
    createdAt: createdAt(),
  },
  (t) => [
    check('members_email_lowercase', sql`${t.email} = lower(${t.email})`),
    uniqueIndex('members_current_email')
      .on(t.familyId, t.role, t.email)
      .where(sql`${t.status} <> 'removed'`),
  ],
);

export const invites = pgTable('invites', {
  id: id(),
  memberId: uuid()
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  invitedBy: uuid()
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  // SHA-256 of the token in the emailed link, as for checks.
  tokenHash: bytea().notNull().unique('invites_token_hash_key'),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  usedAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
});

export const messages = pgTable(
  'messages',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    // Agentboxd's id. Null for a message sent on our own page.
    providerMessageId: text().unique('messages_provider_message_id_key'),
    threadId: text(),
    fromEmail: text().notNull(),
    // Null when the sender is not one of the family's parents. Those rows have no text and no case.
    senderId: uuid().references(() => members.id),
    labels: text().array().notNull().default([]),
    // Agentboxd's screening kept the text from us, so there is nothing to read.
    withheld: boolean().notNull().default(false),
    // Sealed, see seal.ts. Empty if they only sent pictures; null means there was text we didn't
    // keep or can't read.
    rawTextEnc: bytea(),
    receivedAt: timestamp({ withTimezone: true }).notNull(),
    // When the text and the attachments were deleted. What the model read from them stays.
    contentDeletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.familyId, t.receivedAt)],
);

export const attachments = pgTable(
  'attachments',
  {
    id: id(),
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    providerAttachmentId: text(),
    // A picture sent on our own page, sealed. Emailed ones stay with Agentboxd.
    imageEnc: bytea(),
    contentType: text().notNull(),
    // Order they were sent in. Screenshots of one chat have to be read in sequence.
    position: integer().notNull().default(0),
    // Null until read, and for good if there is no legible text in it.
    ocrTextEnc: bytea(),
    ocrConfidence: real(),
  },
  (t) => [unique('attachments_provider_attachment_id_key').on(t.messageId, t.providerAttachmentId)],
);

export const extractions = pgTable(
  'extractions',
  {
    id: id(),
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    modelVersion: text().notNull(),
    output: jsonb(),
    schemaValid: boolean().notNull(),
    fallbackUsed: boolean().notNull().default(false),
    latencyMs: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.messageId)],
);

export const cases = pgTable(
  'cases',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    messageId: uuid()
      .notNull()
      .unique('cases_message_id_key')
      .references(() => messages.id, { onDelete: 'cascade' }),
    state: caseState().notNull().default('reading'),
    route: caseRoute(),
    claimedMemberId: uuid().references(() => members.id),
    requestType: requestType(),
    // As the message gives it: 500 and USD, or no currency if the message doesn't name one.
    amount: numeric({ precision: 14, scale: 2, mode: 'number' }),
    currency: char({ length: 3 }),
    destinationKind: destinationKind(),
    destination: text(),
    flags: text().array().notNull().default([]),
    createdAt: createdAt(),
    closedAt: timestamp({ withTimezone: true }),
    // Whose answer or decision closed it. Null when it closed without one.
    closedBy: uuid().references(() => members.id),
  },
  (t) => [
    index().on(t.familyId, t.createdAt),
    check('cases_currency_has_amount', sql`${t.currency} is null or ${t.amount} is not null`),
  ],
);

export const checks = pgTable(
  'checks',
  {
    id: id(),
    caseId: uuid()
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    memberId: uuid()
      .notNull()
      .references(() => members.id),
    sequence: integer().notNull(),
    // SHA-256 of the token in the emailed link. The token itself is never stored.
    tokenHash: bytea().notNull().unique('checks_token_hash_key'),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    answer: checkAnswer(),
    answeredSub: text(),
    answeredAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique('checks_case_id_sequence_key').on(t.caseId, t.sequence),
    check(
      'checks_answer_is_attributed',
      sql`(${t.answer} is null) = (${t.answeredSub} is null) and (${t.answer} is null) = (${t.answeredAt} is null)`,
    ),
  ],
);

export type AuditDetails = Record<string, string | number | boolean | null>;

// Append-only: the app's role has no UPDATE or DELETE here, see grants.sql. Rows go away only
// with their family.
export const auditEvents = pgTable(
  'audit_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    caseId: uuid().references(() => cases.id, { onDelete: 'cascade' }),
    actor: text().notNull(),
    action: text().notNull(),
    details: jsonb().$type<AuditDetails>().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull(),
    prevHash: bytea(),
    hash: bytea().notNull(),
  },
  (t) => [index().on(t.familyId, t.id), index().on(t.caseId)],
);

export const outboundMessages = pgTable(
  'outbound_messages',
  {
    id: id(),
    caseId: uuid().references(() => cases.id, { onDelete: 'cascade' }),
    inviteId: uuid().references(() => invites.id, { onDelete: 'cascade' }),
    // The change to the family this email reports.
    auditEventId: bigint({ mode: 'number' }).references(() => auditEvents.id, {
      onDelete: 'cascade',
    }),
    memberId: uuid()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    template: text().$type<OutboundTemplate>().notNull(),
    locale: locale().notNull(),
    // The check this email asks about or reports on. Null for the replies that need neither.
    checkId: uuid().references(() => checks.id, { onDelete: 'cascade' }),
    idempotencyKey: text().notNull().unique('outbound_messages_idempotency_key_key'),
    status: outboundStatus().notNull().default('queued'),
    providerMessageId: text(),
    createdAt: createdAt(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.caseId),
    check(
      'outbound_messages_has_one_subject',
      sql`num_nonnulls(${t.caseId}, ${t.inviteId}, ${t.auditEventId}) = 1`,
    ),
  ],
);
