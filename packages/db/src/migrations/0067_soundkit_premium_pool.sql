ALTER TYPE "public"."accounting_period_status" ADD VALUE IF NOT EXISTS 'closed' BEFORE 'voided';--> statement-breakpoint
ALTER TABLE "reward_configuration_versions" ADD COLUMN IF NOT EXISTS "creator_allocation_cap_cents" integer DEFAULT 500 NOT NULL;--> statement-breakpoint
ALTER TABLE "reward_configuration_versions" ADD COLUMN IF NOT EXISTS "creator_allocation_floor_cents" integer DEFAULT 250 NOT NULL;--> statement-breakpoint
ALTER TABLE "reward_configuration_versions" ADD COLUMN IF NOT EXISTS "creator_share_basis_points" integer DEFAULT 2000 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "billed_amount_cents" integer;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN IF NOT EXISTS "premium_price_version_id" text;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "premium_price_versions" (
	"billing_interval" text DEFAULT 'month' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	"currency" text DEFAULT 'USD' NOT NULL,
	"effective_from" timestamp NOT NULL,
	"effective_to" timestamp,
	"id" text PRIMARY KEY NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"metadata" jsonb,
	"plan_code" text DEFAULT 'soundkit_premium' NOT NULL,
	"stripe_price_id" text NOT NULL,
	"unit_amount_cents" integer NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'premium_price_versions_created_by_user_id_user_id_fk'
	) THEN
		ALTER TABLE "premium_price_versions" ADD CONSTRAINT "premium_price_versions_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "premium_price_versions_stripe_price_idx" ON "premium_price_versions" USING btree ("stripe_price_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "premium_price_versions_plan_active_idx" ON "premium_price_versions" USING btree ("plan_code","is_active","effective_from");--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'subscription_premium_price_version_id_premium_price_versions_id_fk'
	) THEN
		ALTER TABLE "subscription" ADD CONSTRAINT "subscription_premium_price_version_id_premium_price_versions_id_fk" FOREIGN KEY ("premium_price_version_id") REFERENCES "public"."premium_price_versions"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;
