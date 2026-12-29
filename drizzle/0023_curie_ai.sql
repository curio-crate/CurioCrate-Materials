-- Curie.AI gateway (docs/curie-ai/plan.pdf). New tables only (DECISIONS D9); nothing existing is altered.
-- Needs founder approval of this SQL before deploy (CLAUDE.md: "Before any migration").
CREATE TABLE IF NOT EXISTS "curie_ai_calls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"key_name" text NOT NULL,
	"account_type" text NOT NULL,
	"actor_key" text NOT NULL,
	"org_id" uuid,
	"mode" text NOT NULL,
	"ok" boolean DEFAULT true NOT NULL,
	"error" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_ai_org_settings" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"ai_enabled" boolean DEFAULT true NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_ai_switches" (
	"role" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"reason" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_class_tutor" (
	"class_id" uuid PRIMARY KEY NOT NULL,
	"help_level" text DEFAULT 'hints' NOT NULL,
	"assessment_lock" boolean DEFAULT false NOT NULL,
	"assessment_lock_until" timestamp with time zone,
	"daily_limit_each" integer DEFAULT 30 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"ref_id" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_kit_catalog" (
	"kit_id" text PRIMARY KEY NOT NULL,
	"kit_ref" uuid,
	"name" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"subject" text NOT NULL,
	"course" text DEFAULT '' NOT NULL,
	"ngss_pe" text[] DEFAULT '{}'::text[] NOT NULL,
	"topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"class_periods" integer DEFAULT 1 NOT NULL,
	"group_size" integer,
	"units_per_kit" integer,
	"prerequisites" text[] DEFAULT '{}'::text[] NOT NULL,
	"safety_level" text DEFAULT '' NOT NULL,
	"safety_notes" text DEFAULT '' NOT NULL,
	"online_lab_url" text,
	"teacher_guide_url" text,
	"lead_time_days" integer DEFAULT 10 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_question_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit_key" text NOT NULL,
	"audience" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"requested" integer DEFAULT 0 NOT NULL,
	"kept" integer DEFAULT 0 NOT NULL,
	"dropped" integer DEFAULT 0 NOT NULL,
	"model" text,
	"review_state" text DEFAULT 'pending' NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid,
	"unit_key" text NOT NULL,
	"course" text DEFAULT '' NOT NULL,
	"ngss_pe" text DEFAULT '' NOT NULL,
	"audience" text NOT NULL,
	"qtype" text NOT NULL,
	"question" text NOT NULL,
	"choices" jsonb,
	"answer_key" text DEFAULT '' NOT NULL,
	"explanation" text DEFAULT '' NOT NULL,
	"kit_id" text,
	"check_status" text DEFAULT 'passed' NOT NULL,
	"review_state" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_year_plan_weeks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"slot" integer DEFAULT 0 NOT NULL,
	"unit" text DEFAULT '' NOT NULL,
	"topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"ngss_pe" text[] DEFAULT '{}'::text[] NOT NULL,
	"teaching_days" integer DEFAULT 5 NOT NULL,
	"kit_id" text,
	"fit_reason" text,
	"periods_needed" integer,
	"owned" boolean,
	"order_by" date,
	"confidence" text,
	"state" text DEFAULT 'proposed' NOT NULL,
	"flag" text,
	"locked" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_year_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"org_id" uuid,
	"class_id" uuid,
	"title" text NOT NULL,
	"source_kind" text NOT NULL,
	"source_sealed" text NOT NULL,
	"calendar" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"kits_per_week" integer DEFAULT 1 NOT NULL,
	"allow_repeats" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'extracting' NOT NULL,
	"error" text,
	"ready_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_ai_calls" ADD CONSTRAINT "curie_ai_calls_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_ai_org_settings" ADD CONSTRAINT "curie_ai_org_settings_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_class_tutor" ADD CONSTRAINT "curie_class_tutor_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_kit_catalog" ADD CONSTRAINT "curie_kit_catalog_kit_ref_kits_id_fk" FOREIGN KEY ("kit_ref") REFERENCES "public"."kits"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_questions" ADD CONSTRAINT "curie_questions_batch_id_curie_question_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."curie_question_batches"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_year_plan_weeks" ADD CONSTRAINT "curie_year_plan_weeks_plan_id_curie_year_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."curie_year_plans"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_year_plans" ADD CONSTRAINT "curie_year_plans_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_year_plans" ADD CONSTRAINT "curie_year_plans_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_year_plans" ADD CONSTRAINT "curie_year_plans_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_ai_calls_actor_idx" ON "curie_ai_calls" USING btree ("role","actor_key","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_ai_calls_org_idx" ON "curie_ai_calls" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_jobs_status_idx" ON "curie_jobs" USING btree ("status","run_after");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_kit_catalog_subject_idx" ON "curie_kit_catalog" USING btree ("subject","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_question_batches_unit_idx" ON "curie_question_batches" USING btree ("unit_key","audience");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_questions_unit_idx" ON "curie_questions" USING btree ("unit_key","audience","review_state");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "curie_year_plan_weeks_plan_week_idx" ON "curie_year_plan_weeks" USING btree ("plan_id","week_start","slot");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_year_plans_teacher_idx" ON "curie_year_plans" USING btree ("teacher_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_year_plans_org_idx" ON "curie_year_plans" USING btree ("org_id");