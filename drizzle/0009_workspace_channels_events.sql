-- Safe to re-run: every object is created only if missing. Preview deploys once ran earlier drafts of these
-- migrations against the shared database, leaving tables the migration journal does not list.
CREATE TABLE IF NOT EXISTS "channel_members" (
	"channel_id" text NOT NULL,
	"admin_id" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_members_channel_id_admin_id_pk" PRIMARY KEY("channel_id","admin_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channels" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"created_by_id" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "presence" (
	"admin_id" uuid PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'auto' NOT NULL,
	"status_text" text DEFAULT '' NOT NULL,
	"dnd_until" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ws_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_channel_id_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_admin_id_admin_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "channels" ADD CONSTRAINT "channels_created_by_id_admin_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "presence" ADD CONSTRAINT "presence_admin_id_admin_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_members_admin_idx" ON "channel_members" USING btree ("admin_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channels_kind_idx" ON "channels" USING btree ("kind","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ws_events_scope_idx" ON "ws_events" USING btree ("scope","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ws_events_created_idx" ON "ws_events" USING btree ("created_at");--> statement-breakpoint
INSERT INTO "channels" ("id", "kind", "name", "topic", "purpose") VALUES
	('all', 'public', 'Everyone', 'The whole Studio team', 'Announcements and anything for the whole team'),
	('curriculum', 'public', 'Curriculum', 'Curriculum department (open to everyone)', 'Lessons, labs, standards and the materials library'),
	('production', 'public', 'Production', 'Production department (open to everyone)', 'Kits, parts, suppliers and codes')
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "channel_members" ("channel_id", "admin_id")
	SELECT c."id", u."id" FROM "channels" c CROSS JOIN "admin_users" u WHERE c."kind" = 'public'
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "channels" ("id", "kind", "name")
	SELECT DISTINCT m."channel", 'dm', 'Direct message' FROM "chat_messages" m WHERE m."channel" LIKE 'dm:%'
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "channel_members" ("channel_id", "admin_id")
	SELECT c."id", u."id" FROM "channels" c JOIN "admin_users" u ON u."id"::text IN (split_part(c."id", ':', 2), split_part(c."id", ':', 3)) WHERE c."kind" = 'dm'
ON CONFLICT DO NOTHING;
