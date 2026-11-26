// One-time content syncs: bring lesson rows that already exist in the database in line with the code, once.
// The seed only inserts missing lessons, so text changes to existing ones need this. Each sync:
//   - runs once (it records itself in audit_log and checks for that record first),
//   - takes a full backup first (scripts/db-backup.mts),
//   - updates only the listed fields of the listed lessons, by slug. Ids, access tiers, class switches and every
//     student record are untouched.
// Approved by the founders on 26 Nov 2026 for the Luminol Field Manual rewrite (DECISIONS D16).
import type postgres from "postgres";
import { CONTENT, cuesFor } from "../src/content/lessons";
import { backupBeforeMigrating } from "./db-backup.mjs";

const SYNCS = [{ id: "luminol-field-manual-v13", kit: "luminol" }];

export async function runContentSyncs(sql: postgres.Sql) {
  for (const sync of SYNCS) {
    const action = `content.sync:${sync.id}`;
    const [done] = await sql`select 1 from audit_log where action = ${action} limit 1`;
    if (done) continue;
    await backupBeforeMigrating(sql, { force: `content-sync-${sync.id}` });
    let n = 0;
    for (const c of CONTENT.filter((x) => x.kit === sync.kit)) {
      const cues = c.narration ? cuesFor(c.narration) : null;
      const r = await sql`
        update content_items set
          title = ${c.title}, summary = ${c.summary}, body = ${sql.json((c.body ?? []) as never)},
          section = ${c.section ?? null}, minutes = ${c.minutes ?? null}, ngss = ${c.ngss ?? []},
          captions = ${cues ? sql.json(cues as never) : null},
          video_duration_sec = ${cues ? Math.ceil(cues[cues.length - 1].end) : null}
        where slug = ${c.slug}`;
      n += r.count;
    }
    await sql`insert into audit_log (action, target_type, target_id, details) values (${action}, 'content', ${sync.kit}, ${sql.json({ updated: n } as never)})`;
    console.log(`content:sync ${sync.id}: ${n} lessons updated`);
  }
}
