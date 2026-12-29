ALTER TABLE "skus" ADD COLUMN IF NOT EXISTS "serves" text DEFAULT 'student' NOT NULL;--> statement-breakpoint
ALTER TABLE "skus" ADD COLUMN IF NOT EXISTS "serves_size" integer;