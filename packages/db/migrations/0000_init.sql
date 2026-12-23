CREATE TYPE "public"."case_route" AS ENUM('trusted_contact', 'guardian_review', 'none_needed', 'unreadable');--> statement-breakpoint
CREATE TYPE "public"."case_state" AS ENUM('reading', 'checking', 'guardian_review', 'confirmed', 'denied', 'unverified', 'closed');--> statement-breakpoint
CREATE TYPE "public"."check_answer" AS ENUM('yes', 'no', 'not_sure');--> statement-breakpoint
CREATE TYPE "public"."destination_kind" AS ENUM('upi', 'bank_account', 'phone', 'link', 'none');--> statement-breakpoint
CREATE TYPE "public"."locale" AS ENUM('hi', 'en');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('guardian', 'parent', 'contact');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('invited', 'active', 'removed');--> statement-breakpoint
CREATE TYPE "public"."outbound_status" AS ENUM('queued', 'sent');--> statement-breakpoint
CREATE TYPE "public"."request_type" AS ENUM('money', 'otp_or_code', 'gift_card', 'click_link', 'none');--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"provider_attachment_id" text NOT NULL,
	"content_type" text NOT NULL,
	"ocr_text_enc" "bytea",
	"ocr_confidence" real,
	CONSTRAINT "attachments_provider_attachment_id_key" UNIQUE("message_id","provider_attachment_id")
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"family_id" uuid NOT NULL,
	"case_id" uuid,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"details" jsonb NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"prev_hash" "bytea",
	"hash" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"state" "case_state" DEFAULT 'reading' NOT NULL,
	"route" "case_route",
	"claimed_member_id" uuid,
	"request_type" "request_type",
	"amount_paise" bigint,
	"destination_kind" "destination_kind",
	"destination" text,
	"flags" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "cases_message_id_key" UNIQUE("message_id")
);
--> statement-breakpoint
CREATE TABLE "checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"answer" "check_answer",
	"answered_sub" text,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checks_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "checks_case_id_sequence_key" UNIQUE("case_id","sequence"),
	CONSTRAINT "checks_answer_is_attributed" CHECK (("checks"."answer" is null) = ("checks"."answered_sub" is null) and ("checks"."answer" is null) = ("checks"."answered_at" is null))
);
--> statement-breakpoint
CREATE TABLE "extractions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"model_version" text NOT NULL,
	"output" jsonb,
	"schema_valid" boolean NOT NULL,
	"fallback_used" boolean DEFAULT false NOT NULL,
	"latency_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "families" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"agentboxd_inbox_id" text NOT NULL,
	"inbox_address" text NOT NULL,
	"is_sandbox" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "families_agentboxd_inbox_id_key" UNIQUE("agentboxd_inbox_id"),
	CONSTRAINT "families_inbox_address_key" UNIQUE("inbox_address")
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"user_id" uuid,
	"role" "member_role" NOT NULL,
	"name" text NOT NULL,
	"relationship" text,
	"email" text NOT NULL,
	"locale" "locale" DEFAULT 'en' NOT NULL,
	"priority" integer DEFAULT 1 NOT NULL,
	"status" "member_status" DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_email_lowercase" CHECK ("members"."email" = lower("members"."email"))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"provider_message_id" text NOT NULL,
	"thread_id" text,
	"from_email" text NOT NULL,
	"sender_id" uuid,
	"labels" text[] DEFAULT '{}' NOT NULL,
	"withheld" boolean DEFAULT false NOT NULL,
	"raw_text_enc" "bytea",
	"received_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_provider_message_id_key" UNIQUE("provider_message_id")
);
--> statement-breakpoint
CREATE TABLE "outbound_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"template" text NOT NULL,
	"locale" "locale" NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "outbound_status" DEFAULT 'queued' NOT NULL,
	"provider_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "outbound_messages_idempotency_key_key" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sso_sub" text NOT NULL,
	"email" text NOT NULL,
	"locale" "locale" DEFAULT 'en' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_sso_sub_key" UNIQUE("sso_sub")
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_claimed_member_id_members_id_fk" FOREIGN KEY ("claimed_member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extractions" ADD CONSTRAINT "extractions_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_members_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_family_id_id_index" ON "audit_events" USING btree ("family_id","id");--> statement-breakpoint
CREATE INDEX "audit_events_case_id_index" ON "audit_events" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "cases_family_id_created_at_index" ON "cases" USING btree ("family_id","created_at");--> statement-breakpoint
CREATE INDEX "extractions_message_id_index" ON "extractions" USING btree ("message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_current_email" ON "members" USING btree ("family_id","role","email") WHERE "members"."status" <> 'removed';--> statement-breakpoint
CREATE INDEX "messages_family_id_received_at_index" ON "messages" USING btree ("family_id","received_at");--> statement-breakpoint
CREATE INDEX "outbound_messages_case_id_index" ON "outbound_messages" USING btree ("case_id");