-- Lab Playground (docs/lab-playground.md): who may design labs, their labs, submissions, reviews and what is live.
-- New tables only (DECISIONS D9); nothing existing is altered.
-- Needs founder approval of this SQL before deploy (CLAUDE.md: "Before any migration").
CREATE TABLE IF NOT EXISTS "lab_collaborators" (
	"project_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_collaborators_project_id_teacher_id_pk" PRIMARY KEY("project_id","teacher_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"author_id" uuid,
	"text" text NOT NULL,
	"anchor" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_designers" (
	"teacher_id" uuid PRIMARY KEY NOT NULL,
	"can_design" boolean DEFAULT false NOT NULL,
	"can_design_by_id" uuid,
	"can_design_at" timestamp with time zone,
	"can_design_note" text DEFAULT '' NOT NULL,
	"certification" text DEFAULT 'none' NOT NULL,
	"certification_by_id" uuid,
	"certification_at" timestamp with time zone,
	"certification_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_project_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"spec" jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"author_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"draft" jsonb NOT NULL,
	"rev" integer DEFAULT 1 NOT NULL,
	"copied_from" text,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"project_id" uuid,
	"designer_id" uuid,
	"submission_id" uuid,
	"content_id" uuid,
	"version" integer NOT NULL,
	"spec" jsonb NOT NULL,
	"live" boolean DEFAULT true NOT NULL,
	"approved_by_id" uuid,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unpublished_by_id" uuid,
	"unpublished_at" timestamp with time zone,
	"unpublished_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"reviewer_id" uuid,
	"accuracy" integer NOT NULL,
	"safety" integer NOT NULL,
	"learning" integer NOT NULL,
	"usability" integer NOT NULL,
	"feedback" jsonb NOT NULL,
	"recommendation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lab_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"project_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"submitted_by_id" uuid NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"report" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_collaborators" ADD CONSTRAINT "lab_collaborators_project_id_lab_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lab_projects"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_collaborators" ADD CONSTRAINT "lab_collaborators_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_comments" ADD CONSTRAINT "lab_comments_project_id_lab_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lab_projects"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_comments" ADD CONSTRAINT "lab_comments_author_id_teachers_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_designers" ADD CONSTRAINT "lab_designers_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_designers" ADD CONSTRAINT "lab_designers_can_design_by_id_admin_users_id_fk" FOREIGN KEY ("can_design_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_designers" ADD CONSTRAINT "lab_designers_certification_by_id_admin_users_id_fk" FOREIGN KEY ("certification_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_project_versions" ADD CONSTRAINT "lab_project_versions_project_id_lab_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lab_projects"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_project_versions" ADD CONSTRAINT "lab_project_versions_author_id_teachers_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_projects" ADD CONSTRAINT "lab_projects_owner_id_teachers_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_projects" ADD CONSTRAINT "lab_projects_updated_by_id_teachers_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_publications" ADD CONSTRAINT "lab_publications_project_id_lab_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lab_projects"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_publications" ADD CONSTRAINT "lab_publications_designer_id_teachers_id_fk" FOREIGN KEY ("designer_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_publications" ADD CONSTRAINT "lab_publications_submission_id_lab_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."lab_submissions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_publications" ADD CONSTRAINT "lab_publications_content_id_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content_items"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_publications" ADD CONSTRAINT "lab_publications_approved_by_id_admin_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_publications" ADD CONSTRAINT "lab_publications_unpublished_by_id_admin_users_id_fk" FOREIGN KEY ("unpublished_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_reviews" ADD CONSTRAINT "lab_reviews_submission_id_lab_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."lab_submissions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_reviews" ADD CONSTRAINT "lab_reviews_reviewer_id_admin_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_submissions" ADD CONSTRAINT "lab_submissions_project_id_lab_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lab_projects"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_submissions" ADD CONSTRAINT "lab_submissions_version_id_lab_project_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."lab_project_versions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_submissions" ADD CONSTRAINT "lab_submissions_submitted_by_id_teachers_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "lab_submissions" ADD CONSTRAINT "lab_submissions_decided_by_id_admin_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_collaborators_teacher_idx" ON "lab_collaborators" USING btree ("teacher_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_comments_project_idx" ON "lab_comments" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lab_project_versions_number_idx" ON "lab_project_versions" USING btree ("project_id","number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_projects_owner_idx" ON "lab_projects" USING btree ("owner_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lab_publications_slug_idx" ON "lab_publications" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lab_publications_project_idx" ON "lab_publications" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_publications_content_idx" ON "lab_publications" USING btree ("content_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lab_reviews_reviewer_idx" ON "lab_reviews" USING btree ("submission_id","reviewer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_submissions_status_idx" ON "lab_submissions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_submissions_project_idx" ON "lab_submissions" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lab_submissions_one_certification_idx" ON "lab_submissions" USING btree ("submitted_by_id") WHERE kind = 'certification' and status = 'submitted';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lab_submissions_one_publish_idx" ON "lab_submissions" USING btree ("project_id") WHERE kind = 'publish' and status = 'submitted';
