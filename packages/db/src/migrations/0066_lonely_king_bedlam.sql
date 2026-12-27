ALTER TYPE "public"."collaborator_role" ADD VALUE 'performer' BEFORE 'producer';--> statement-breakpoint
ALTER TYPE "public"."collaborator_role" ADD VALUE 'featured_artist' BEFORE 'producer';--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "samples_cleared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "tracks" SET "samples_cleared" = true;