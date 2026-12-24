ALTER TABLE "attachments" ALTER COLUMN "provider_attachment_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ALTER COLUMN "provider_message_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "image_enc" "bytea";