CREATE TABLE IF NOT EXISTS "class_lesson_plan" (
	"class_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"scheduled_for" date,
	"taught_at" timestamp with time zone,
	"updated_by_teacher_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_lesson_plan_class_id_content_id_pk" PRIMARY KEY("class_id","content_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_teacher_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"data" jsonb,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_teacher_outputs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"content_id" uuid,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "curie_teacher_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"title" text NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "school_cart_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"sku_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"note" text,
	"added_by_teacher_id" uuid,
	"source" text DEFAULT 'orders' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"school_order_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "school_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"submitted_by_teacher_id" uuid,
	"payment" text NOT NULL,
	"quote_ids" uuid[] NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teacher_context" (
	"teacher_id" uuid PRIMARY KEY NOT NULL,
	"grade" text,
	"period_minutes" integer,
	"class_count" integer,
	"class_size" integer,
	"curriculum_name" text,
	"curriculum" text,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "class_lesson_plan" ADD CONSTRAINT "class_lesson_plan_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "class_lesson_plan" ADD CONSTRAINT "class_lesson_plan_content_id_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "class_lesson_plan" ADD CONSTRAINT "class_lesson_plan_updated_by_teacher_id_teachers_id_fk" FOREIGN KEY ("updated_by_teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_teacher_messages" ADD CONSTRAINT "curie_teacher_messages_thread_id_curie_teacher_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."curie_teacher_threads"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_teacher_messages" ADD CONSTRAINT "curie_teacher_messages_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_teacher_outputs" ADD CONSTRAINT "curie_teacher_outputs_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_teacher_outputs" ADD CONSTRAINT "curie_teacher_outputs_content_id_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content_items"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "curie_teacher_threads" ADD CONSTRAINT "curie_teacher_threads_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "school_cart_lines" ADD CONSTRAINT "school_cart_lines_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "school_cart_lines" ADD CONSTRAINT "school_cart_lines_sku_id_skus_id_fk" FOREIGN KEY ("sku_id") REFERENCES "public"."skus"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "school_cart_lines" ADD CONSTRAINT "school_cart_lines_added_by_teacher_id_teachers_id_fk" FOREIGN KEY ("added_by_teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "school_orders" ADD CONSTRAINT "school_orders_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "school_orders" ADD CONSTRAINT "school_orders_submitted_by_teacher_id_teachers_id_fk" FOREIGN KEY ("submitted_by_teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "teacher_context" ADD CONSTRAINT "teacher_context_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_teacher_messages_thread_idx" ON "curie_teacher_messages" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_teacher_messages_teacher_idx" ON "curie_teacher_messages" USING btree ("teacher_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_teacher_outputs_teacher_idx" ON "curie_teacher_outputs" USING btree ("teacher_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "curie_teacher_threads_teacher_idx" ON "curie_teacher_threads" USING btree ("teacher_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "school_cart_org_idx" ON "school_cart_lines" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "school_orders_org_idx" ON "school_orders" USING btree ("org_id");--> statement-breakpoint
ALTER TABLE "teacher_context" ADD COLUMN IF NOT EXISTS "class_size" integer;
