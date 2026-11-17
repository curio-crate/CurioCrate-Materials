CREATE TABLE "student_progress" (
	"student_session_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "student_progress_student_session_id_content_id_pk" PRIMARY KEY("student_session_id","content_id")
);
--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "nicknames_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "join_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "student_sessions" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_student_session_id_student_sessions_id_fk" FOREIGN KEY ("student_session_id") REFERENCES "public"."student_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_content_id_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_progress_class_idx" ON "student_progress" USING btree ("class_id");