CREATE TABLE "passkey_uses" (
	"passkey_id" text NOT NULL,
	"used_at" timestamp with time zone NOT NULL,
	"session" "bytea" NOT NULL,
	"contested" boolean DEFAULT false NOT NULL,
	CONSTRAINT "passkey_uses_passkey_id_used_at_pk" PRIMARY KEY("passkey_id","used_at"),
	CONSTRAINT "passkey_uses_session_key" UNIQUE("session")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "passkey_ids" text[] DEFAULT '{}' NOT NULL;