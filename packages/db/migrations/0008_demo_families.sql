ALTER TABLE "families" DROP CONSTRAINT "families_agentboxd_inbox_id_key";--> statement-breakpoint
ALTER TABLE "families" DROP CONSTRAINT "families_inbox_address_key";--> statement-breakpoint
CREATE UNIQUE INDEX "families_agentboxd_inbox_id_key" ON "families" USING btree ("agentboxd_inbox_id") WHERE not "families"."is_sandbox";--> statement-breakpoint
CREATE UNIQUE INDEX "families_inbox_address_key" ON "families" USING btree ("inbox_address") WHERE not "families"."is_sandbox";