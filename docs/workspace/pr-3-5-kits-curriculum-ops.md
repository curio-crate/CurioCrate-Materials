# PR 3-5: Kit development, curriculum development, operations

Branch `workspace/phase-3-5-kits-curriculum-ops` → `main`, stacked on PR 1b (`4238a46`). Covers Phases 3, 4 and 5 of
`00-audit.md` in one pass. No existing page was restyled: new screens reuse the Studio classes, and the few new
classes (board, calendar, timeline) are appended to `studio.css` using existing tokens only.

## Phase 3: Kit development

- **Pipeline board** (`/admin/pipeline`, every Studio role can read it): Idea → Spec → Prototype → Pilot →
  Production-ready → Launched. Each kit appears once, with its stage owner, due date, gate state and open to-dos.
- **Gates** (`src/lib/pipeline.ts`, rules in `pipeline-shared.ts`): a kit moves forward one stage at a time and only
  after the gate at the end of its stage is approved. Heads or Admins approve; the final gate (Production-ready →
  Launched) is **Admin only**. Moving back voids the approvals of the stages it re-enters. "Request approval"
  notifies the people who can approve. Production (the `kits` permission), Admins, or the current stage's owner move
  kits.
- **Kit record** (`/admin/kits/[id]`, tabs): Overview (pipeline, owner and due date per stage, linked lessons with
  their review state, the online version, stage history), Spec (six sections), Bill of materials (parts, supplier
  with link, unit cost, quantity, notes, rolled-up cost; unpriced parts make it a minimum) with **version history**
  (each version freezes the BOM and its cost; versions are never edited), Files & assets (Google Drive links and
  library assets), To-dos, Discussion. Everyone in Studio reads it; Production and Admins edit.
- **Online version:** a physical kit links to its online kit (`kits.online_kit_id`), shown with the teacher-site link.
- **To-dos:** optional kit, lesson, start date and dependencies ("waits for"); a to-do can't be marked done while a
  dependency is open. **Calendar** (month grid with to-do deadlines and kit stage due dates) and **Timeline**
  (start-to-deadline bars, eight weeks) views on `/admin/tasks`. Who gives to-dos to whom is unchanged.

## Phase 4: Curriculum development

- **Lesson editor sections** on `/admin/content/[id]`: Objectives, Materials, Procedure, Assessment, Teacher notes,
  plus free text. Saved sections are compiled into the site's existing lesson blocks, so the **preview** (rendered
  with the teacher site's `LessonBlocks`) is what teachers see. Teacher notes are a teacher callout, which student
  views now drop.
- **Standards:** the 71 NGSS high-school performance expectations are bundled (`src/lib/ngss-hs.ts`, short
  paraphrased titles, linked to nextgenscience.org). Picker with search and discipline filter in the editor;
  `/admin/standards` searches/filters standards, shows the lessons tagged with each and "not covered yet".
- **Review workflow:** draft → review → approved → published (`src/lib/review.ts`). New lessons and labs start as
  **drafts**; everything created before this PR stays published. Only published lessons (and the materials inside
  them) reach teachers and students (`src/lib/content.ts`); Studio accounts still preview. The person who sent a
  lesson for review can't approve it. Heads and Admins approve and publish, choosing **free / kit purchasers /
  subscribers** at publish time. Review requests and decisions go to the Inbox.
- **Comments** anchored to a section (or the whole lesson), resolvable; open counts show next to each section.
- **Asset library** (`/admin/assets`): images, SVG diagrams, videos, PDFs in R2 under `assets/`. Compression rules
  (shown on the page, `src/lib/assets-shared.ts`): photos scaled in the browser to 2560 px and re-encoded as WebP
  when still over 1.5 MB; 480 px JPEG thumbnails; SVG kept and served sandboxed; video masters kept untouched (Mux
  encodes when a video goes into a lesson's video slot). Bytes are sniffed on the server; an asset in use can't be
  deleted.

## Phase 5: Operations

- **Dashboard** on Studio Home (above the existing tiles): my to-dos, mentions (chat messages with `@username`,
  `@first-name`, `@channel`, `@here` in conversations I can read), pending approvals (gates I can approve, lessons to
  review or publish), kits by stage, deadlines in the next two weeks.
- **Global search** (`/admin/search`): chat, kits (including spec text), lessons, to-dos, Drive links, assets.
  Chat results come only from conversations the person can read; to-dos only from departments they see.
- **Audit log:** `audit_log.actor_admin_id` on every new Studio action (`src/lib/studio-audit.ts`); older rows are
  matched by username. Filters (person, action group, record type, dates), paging, CSV export.

## Schema and migration

- `drizzle/0012_workspace_kits_curriculum_ops.sql`, additive only: tables `kit_stage_history`, `kit_approvals`,
  `assets`, `record_links`, `comments`, `content_reviews`, `task_dependencies`; columns on `kits`, `kit_parts`,
  `kit_versions`, `content_items` (`state` default `published`), `tasks`, `audit_log`. Backfill: kits that aren't
  drafts start at Launched.
- **Numbered 0012 on purpose:** PR 1c (in progress on `workspace/phase-1c-messages`) adds `0011_workspace_messages`.
  This branch has no 0011, which the migrator accepts. When both land, rebase this branch on 1c and re-run
  `npx drizzle-kit generate` once so `meta/0012_snapshot.json` chains from 1c's snapshot (the SQL doesn't change).

## Tests

- `tests/workspace-kits-curriculum-ops.test.ts` (new, 12 tests): gate rules including Admin-only final gate and
  voiding on move back, BOM snapshot immutability and cost roll-up, online-kit and link validation, discussion,
  task dependencies, section compilation, draft hiding and the review workflow end to end (submitter can't approve,
  publish sets the tier on the lesson and its materials), NGSS search, global search permission filtering,
  mentions, audit rows with the account id.
- `tests/kits.test.ts`: parts carry `notes` and `supplierUrl`. Full suite: 119 passed.

## Known limits (fast pass)

- Drive files are links (title + URL), not the Phase 2 Picker/OAuth integration, which hasn't been built yet.
- Search uses `ILIKE`, not full-text indexes; fine for this team's volume.
- Calendar days are UTC.
- Asset videos play from storage in Studio; putting one into a lesson still goes through the lesson's video upload.
