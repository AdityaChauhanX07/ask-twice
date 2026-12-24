ALTER TABLE "cases" ADD COLUMN "amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "currency" char(3);--> statement-breakpoint
UPDATE "cases" SET "amount" = "amount_paise" / 100.0, "currency" = 'INR' WHERE "amount_paise" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "cases" DROP COLUMN "amount_paise";--> statement-breakpoint
ALTER TABLE "cases" ADD CONSTRAINT "cases_currency_has_amount" CHECK ("cases"."currency" is null or "cases"."amount" is not null);