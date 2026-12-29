import fs from "node:fs";
import path from "node:path";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";

/*
 * "No student data" for everything built from the teacher platform on (DECISIONS D9). New tables and new forms must
 * not hold student names, emails, birthdays or anything about a pupil. Tables that existed on 2026-11-23 belong to
 * the existing student features, which stay exactly as they are, so they are listed here and skipped.
 * Do not add a table to this list: a new table that needs student data needs a founder decision first.
 */
const LEGACY_TABLES = new Set([
  "organizations", "teachers", "auth_accounts", "sessions", "admin_users", "admin_sessions", "kits", "kit_parts",
  "kit_versions", "content_items", "orders", "order_lines", "redemption_codes", "entitlements", "video_playbacks",
  "content_views", "audit_log", "classes", "class_assignments", "student_sessions", "student_accounts",
  "student_account_sessions", "student_progress", "lab_runs", "curie_messages", "curie_usage", "subscriptions",
  "stripe_events", "chat_messages", "chat_reads", "notifications", "tasks", "task_dependencies", "trash",
  "channels", "channel_members", "ws_events", "presence", "user_groups", "user_group_members", "message_edits",
  "message_files", "reactions", "pins", "saved_items", "channel_bookmarks", "link_previews", "channel_settings",
  "notify_prefs", "push_subscriptions", "scheduled_messages", "reminders", "huddles", "google_connections",
  "drive_files", "drive_attachments", "kit_stage_history", "kit_approvals", "assets", "record_links", "comments",
  "content_reviews",
]);

/** The brief's pattern, plus any column about a student at all. */
const FORBIDDEN = /student_name|student_email|pupil|dob|birth|student/i;

/** Where the new teacher-platform features live. Every form field in these folders is checked. */
const NEW_FEATURE_DIRS = ["src/app/(site)/(platform)", "src/features", "src/app/admin/store"];

const tables = Object.values(schema).filter((v) => v instanceof PgTable) as unknown as PgTable[];

function filesIn(dir: string): string[] {
  const full = path.join(process.cwd(), dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full, { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && /\.(tsx?|jsx?)$/.test(e.name)).map((e) => path.join(e.parentPath, e.name));
}

describe("no student data in new features", () => {
  it("the pattern catches what it should", () => {
    for (const bad of ["student_name", "student_email", "pupil_id", "dob", "birth_year", "student_id"]) expect(bad).toMatch(FORBIDDEN);
    for (const ok of ["teacher_id", "school_id", "qty_per_group", "class_size"]) expect(ok).not.toMatch(FORBIDDEN);
  });

  it("every legacy table still exists (so the list can't silently cover a new table)", () => {
    const names = new Set(tables.map((t) => getTableConfig(t).name));
    for (const t of LEGACY_TABLES) expect(names.has(t), t).toBe(true);
  });

  it("no new table has a column for student data", () => {
    const bad: string[] = [];
    for (const t of tables) {
      const cfg = getTableConfig(t);
      if (LEGACY_TABLES.has(cfg.name)) continue;
      if (FORBIDDEN.test(cfg.name)) bad.push(cfg.name);
      for (const c of cfg.columns) if (FORBIDDEN.test(c.name)) bad.push(`${cfg.name}.${c.name}`);
    }
    expect(bad).toEqual([]);
  });

  it("no form in the new features asks for student data", () => {
    const bad: string[] = [];
    for (const dir of NEW_FEATURE_DIRS)
      for (const f of filesIn(dir)) {
        const src = fs.readFileSync(f, "utf8");
        for (const m of src.matchAll(/(?:name|id|htmlFor)=(?:"([^"]+)"|{"([^"]+)"})|register\("([^"]+)"/g)) {
          const field = m[1] ?? m[2] ?? m[3];
          if (FORBIDDEN.test(field)) bad.push(`${path.relative(process.cwd(), f)}: ${field}`);
        }
      }
    expect(bad).toEqual([]);
  });
});
