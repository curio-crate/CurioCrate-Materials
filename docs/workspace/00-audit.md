# Curiocrate Workspace: Phase 0 audit

Written 16 November 2026 from the code on `origin/main` (commit `25371ee`, the code deployed at
materials.curiocrate.org and studio.curiocrate.org) and from the live site. Nothing below is from memory.

Goal of the programme: Studio (studio.curiocrate.org, `/admin`) becomes Curiocrate's internal home base for
communication, kit development, curriculum development and project tracking. Google Drive, Docs, Sheets and
Slides are the only outside tools, built in rather than replaced.

Companion documents, written as each phase ships: `01-architecture.md` (this document's section 4, kept current),
`setup.md`, `environment.md`, `oauth-google.md`, `deployment.md`, and one `pr-*.md` per pull request.

---

## 0. Where the repository and the live site stand

| Fact | Detail |
| --- | --- |
| Live code | `origin/main` at `25371ee`. Every push to `main` deploys (Vercel). Neon Postgres (`/api/health` reports `db: postgres`), Cloudflare R2, Mux keys optional. |
| Two hosts, one app | `src/proxy.ts` splits the app: materials.curiocrate.org (teachers and students) and studio.curiocrate.org (`/admin`, `/company/login`). Studio paths on the Materials host redirect (308) to Studio. The Studio cookie is host-only. |
| Local checkout | Was on a stale `redesign` branch, 63 files of uncommitted work behind `origin/main` by 7 commits, with one TypeScript error. That work is superseded by the `revamp` PR (#5) already merged into `main`. I committed it as-is on the local `redesign` branch (`0f4e09b`, never pushed) so nothing is lost, and branched all workspace work from `origin/main`. |
| Tests | `tests/*.test.ts` (vitest, in-memory PGlite per suite): access rules, redeem, kits, files, Studio security, team chat and to-dos, students, payments. `e2e/` has Playwright helpers only, no specs. CI runs lint, typecheck and build, not the tests. |
| Push access | Branch pushes work. The `gh` CLI is not installed, so each PR is opened from a compare link I give in the phase report, with its description in `docs/workspace/pr-*.md`. Nothing is merged to `main` by me. |
| Saved logins | Studio accounts (`admin_users`), sessions, the `/company/login` page, cookie name and the bootstrap account are kept exactly as they are. The workspace is the existing Studio, grown. |

---

## 1. Inventory: every operational feature that exists today

Legend for "Status": **works** = used as designed; **limited** = works but short of the requirement; **broken** = a bug
or a dead end found in the code.

### 1.1 Access, roles, accounts

| Feature | What it does | Status | What is missing | What I will do and why |
| --- | --- | --- | --- | --- |
| Studio login (`/company/login`, `src/lib/auth/admin.ts`) | Username or email + password (scrypt), 12-hour database-backed session in a signed cookie, per-account lockout after 8 failures, per-IP limiter, audit rows, admin notifications on risk. Bootstrap account from `ADMIN_USERNAME`/`ADMIN_PASSWORD`. | works | Nothing for this programme. | **Keep untouched.** It is the workspace login. |
| Roles (`src/lib/auth/roles.ts`) | Five roles: Admin, Head of Production, Product Officer, Head of Curriculum, Director of Curriculum. Permission list per role, enforced in every page, action and route. Departments (curriculum, production) drive to-dos and notifications. | works | The brief asks for Admin, Staff, Creator, Viewer. There is no read-only role. | **Add one role, `viewer`, and a tier mapping**: Admin → Admin; Heads → Staff; Product Officer and Director of Curriculum → Creator; `viewer` → Viewer. Existing roles, labels and department rules stay (the owner's model, and `tests/team.test.ts` pins them). New permissions (`chat`, `kits.pipeline`, `kits.approve`, `lessons.review`, `lessons.publish`, `assets`, `drive`) are added to the same table. |
| Team & roles (`/admin/team`) | Add people by email with a temporary password, change role, disable, reset password; keeps at least one active admin. | works | No way to set a person's department-independent tier; no user groups. | Extend with the Viewer role and (Phase 1) user groups for @mentions. |
| My account (`/admin/account`) | Change password, profile picture (PNG/JPG/WebP, sniffed). | works | No notification settings, no Google connection, no status. | Add notification preferences, Do Not Disturb, Google Drive connection, presence status here. |
| Security (`/admin/security`) | Sharing alerts for teachers, failed Studio sign-ins. | works | n/a | Keep. |

### 1.2 Communication

| Feature | What it does | Status | What is missing | What I will do and why |
| --- | --- | --- | --- | --- |
| Chat (`/admin/chat`, `src/lib/team/chat.ts`, `ChatApp.tsx`) | Three fixed public channels (#Everyone, #Curriculum, #Production) and one-to-one DMs (channel id `dm:<a>:<b>`). Text up to 4 000 chars, one file per message (100 MB, presigned PUT to R2, images sniffed and shown inline). Polling every 2 s with a 3 s overlap, unread counts per channel, delete (sender or admin) to Recently deleted, optimistic send with retry, paste and drop files, day separators, grouping. | limited | Everything in the Phase 1 list: created channels, private channels, group DMs, threads, mentions, @channel/@here, user groups, reactions, edit history, pins, bookmarks, saved items, activity feed, presence, typing, rich text, code blocks, link previews, multiple files per message, search, scheduled messages, reminders, per-channel notification settings, DND, push, email digest, shortcuts, quick switcher, huddles, deep-link cards. | **Grow it, do not replace it.** The message table, file path, read markers and the UI shell are sound. Channels become rows (`channels`, `channel_members`) with the three existing ids kept as seeded public channels so old messages and reads keep working. Polling is replaced by server-sent events with polling as the fallback (section 4.1). Each Phase 1 PR adds one slice; the chat stays usable between PRs. |
| Inbox (`/admin/inbox`, `notify.ts`) | Per-person notifications (to-do assigned/done/overdue, kit created, sign-in, security) with read state, "mark all read", "clear read", a toast when one arrives (15 s pulse). | works | Only six kinds; no mentions, approvals, reviews, comments; no delivery outside the browser tab. | Becomes the **Activity feed**: mentions, replies, reactions to your messages, approvals, review requests, comments, due dates. Same table, more kinds, plus push and email delivery (section 4.5). |
| Sidebar badges (`StudioLive.tsx`, `/api/admin/pulse`) | Unread counts for Inbox, Chat, To-dos, polled every 15 s. | works | Not live; counts only. | Fed by the event stream; falls back to the pulse. |

### 1.3 Project tracking

| Feature | What it does | Status | What is missing | What I will do and why |
| --- | --- | --- | --- | --- |
| To-dos (`/admin/tasks`, `tasks.ts`) | Heads and Admins give a Director of Curriculum or Product Officer a to-do with a deadline and notes; department visibility; done/reopen/delete; overdue notice once a day via cron. | limited | No assignment to a kit or lesson, no dependencies, no subtasks, no calendar or timeline, no comments, no labels, cannot be created by the assignee for themselves, no link to chat. | Keep the table and rules as the base and extend it (Phase 3): optional `kit_id` / `content_id`, dependencies, start dates, stage, a calendar and a timeline view, comment threads. The existing page becomes the "My tasks" list inside the unified dashboard. |
| Recently deleted (`/admin/trash`) | 30-day trash for lessons, materials and chat messages; restore keeps ids and files. | works | Not used for kits, tasks or channels. | Extend to the new record types where deletion is possible (channels archived instead of deleted; kits already delete permanently with a strong confirm, that stays). |
| Audit log (`/admin/audit`) | Last 100 rows of `audit_log` (teacher and Studio actions mixed). | limited | No filters, no paging, no actor join for Studio accounts, no export, no retention statement. | Phase 5: filter by actor, action, target, date; paging; CSV export; every admin action in the workspace writes a row. |
| Usage (`/admin/usage`) | Streaming minutes by school. | works | n/a | Keep. |

### 1.4 Kit development

| Feature | What it does | Status | What is missing | What I will do and why |
| --- | --- | --- | --- | --- |
| Kits directory (`/admin/kits`, `kit-studio.ts`) | Create online or physical kits (name, 3-character code prefix, grades, tagline), two states (draft, published), identity edit, permanent delete with cascade. | limited | No pipeline stages, no approval gates, no owner per stage, no spec, no discussion, no version history beyond one `kit_versions` row, no due dates. | Phase 3: pipeline board on top of `kits` with a `kit_stages` history table, gates with required approvals, Admin-only final gate, owners per stage, spec sections, discussion thread (a chat channel per kit), timeline. |
| Parts and pricing (`PartsEditor.tsx`, `kit_parts`) | One editable table per physical kit: name, quantity, unit cost, supplier; live total; CSV export; feeds "In the box" for teachers. | works | No currency other than USD, no part reuse across kits, no supplier records, no cost history. | This is the bill of materials. Keep the editor (it is structured data, not a spreadsheet replacement) and add: supplier links, notes, rolled-up cost per version, "Open as Google Sheet" export (Phase 2) for anyone who wants to work in Sheets. |
| Kit versions (`kit_versions`) | One current version per kit, created at kit creation. | limited | Nothing creates new versions; no diff; no release notes UI. | Phase 3: versions become first-class (create, notes, BOM snapshot, current flag) with history. |
| Online activities (`Activities.tsx`) | Upload HTML/JS/zip packages for an online kit. | works | n/a | Keep. Each physical kit links to its online kit (`kits.online_kit_id`, Phase 3). |
| Materials library (`/admin/files`, `/admin/files/[kit]`) | Per-kit profile: details, NGSS, manuals, lessons and their materials, parts, publish switch. | works | n/a for kits | Keep as the "content" tab of the kit record. |

### 1.5 Curriculum development

| Feature | What it does | Status | What is missing | What I will do and why |
| --- | --- | --- | --- | --- |
| Create a new lesson panel (`LessonsBoard.tsx`, `LessonPanel.tsx`) | Details, NGSS codes, package upload, materials (training, demo, manual, teacher manual, file) with progress. Saved items are live to teachers at once. | limited | No draft/review/approved/published workflow (publishing is instant), no inline comments, no structured sections (objectives, materials, procedure, assessment, teacher notes), no standards search. | Phase 4: a `content_items.state` column with the four states, where only `published` is visible on the teacher site; the structured sections become typed blocks in the existing `body` JSON; inline comments anchored to blocks; standards tagging with the NGSS high-school list bundled for search. The panel is extended, not rewritten. |
| Content editor (`/admin/content/[id]`, `ContentEditor.tsx`) | Block-based text editor for lesson bodies (`parseBody`/`bodyToText`: paragraphs, headings, steps, lists, materials, callouts, tables). Tier, kit, parent, uploads. | limited | A plain textarea with a mini-markup; no sections, no preview, no comments. | Becomes the lab/lesson editor with sections (Phase 4). The `Block` union already covers most section bodies; `section` blocks are added. |
| Access gating (`access.ts`, `requiredTier`) | free / kit owner / subscription per item, enforced on every lesson, file and video. | works | "Kit purchasers" maps to `kit_owner`; already there. | Keep. Publishing from the workspace sets `requiredTier` and `state`. |
| Video pipeline (`video.ts`, `transcode.ts`, Mux) | Mux signed playback when configured; otherwise a local ffmpeg HLS stand-in. | works | No shared asset library; videos only exist as lesson materials. | Phase 4 asset library: videos go to Mux (compression and HLS by Mux), images and diagrams to R2 with client-side downscaled thumbnails. Rules in section 4.2. |

### 1.6 Homegrown document or sheet features (Phase 2 asks for the list)

| Feature | Verdict | Reason |
| --- | --- | --- |
| Lesson body block editor (`ContentEditor`, `parseBody`) | **Keep** | It is the curriculum's structured content that renders on the teacher site; a Google Doc cannot be gated, versioned per kit, or rendered with the site's lesson blocks. It becomes the Phase 4 section editor. Attached Drive files are allowed inside lessons. |
| Parts and pricing table (`PartsEditor`) | **Keep, add Sheets export** | It is the bill of materials with rolled-up cost. A spreadsheet would lose the link to "In the box" and the kit cost. "Open as Google Sheet" (Phase 2) covers people who prefer Sheets. |
| CSV exports (parts, codes, class results) | **Keep, add "Open as Google Sheet"** | Same data, one more destination. |
| QR code sheets (print page) | **Keep** | Not a doc feature. |
| Chat file attachments (R2) | **Keep, add Drive as a second source** | Desktop drops can go to a Drive folder (Phase 2) or stay in R2; both render the same card. |

There is no homegrown docs or sheets editor to retire.

### 1.7 Infrastructure the workspace depends on

| Piece | Today | Gap | Decision |
| --- | --- | --- | --- |
| Realtime | Polling (2 s chat, 15 s pulse). | No push to the browser; typing and presence need ≤1 s. | Server-sent events over an outbox table (4.1). |
| Storage | R2 with presigned PUT/GET; local disk in dev. | No Drive. | R2 for uploads and assets; Drive for documents (4.2). |
| Email | None. | Digests, invitations. | Resend when `RESEND_API_KEY` is set; local outbox folder otherwise (4.5). |
| Browser push | None. | Phase 1 requirement. | Web Push with VAPID keys (4.5). |
| Search | `ILIKE` on a few admin pages. | Full-text with filters across everything. | Postgres full-text search, generated `tsvector` columns, GIN indexes (4.4). |
| Headers | One CSP and `Permissions-Policy: camera=(), microphone=()` for every path. | Huddles and the Google Picker need camera, microphone, screen capture and Google frames on Studio paths only. | A second `headers()` rule for `/admin/:path*` (4.6). Teacher and student pages keep today's headers byte for byte. |
| Cron | One daily Vercel cron. | Scheduled messages, reminders and digests need finer timing. | Opportunistic delivery on every event-stream tick plus the cron as backstop (4.5); no dependence on the Vercel plan's cron limits. |

---

## 2. What is broken today (found in the code)

1. **Local checkout drift.** The working tree was 7 commits behind the live `main`, on a branch with uncommitted work and a type error (`library/FilterForm.tsx`). Fixed by preserving it on `redesign` and branching from `origin/main`.
2. **Chat read markers race.** `channelMessages` marks a channel read on every poll, including when the tab is hidden (the poll runs at 10 s when hidden). A message that arrives while the tab is in the background is counted as read. Fix in Phase 1: read markers move only on an explicit client "seen" call sent when the conversation is visible and focused.
3. **Unread query scans by `LIKE`.** `unreadByChannel` matches DMs with `channel like 'dm:%<id>%'`, which cannot use an index and also matches a group channel that happens to contain the id. Replaced by `channel_members` joins.
4. **Pulse toasts repeat.** `unreadSince` returns the five newest unread notifications newer than `since`; after a server re-render `since` resets to "now" on the client, so an unread notification from before the reload never toasts, while one that arrives during a slow request can toast twice. Replaced by event ids on the stream.
5. **Audit log has no actor join for Studio accounts.** Rows store `actor_email` (the Studio username) and `actor_teacher_id` (always null for Studio). The page shows raw usernames and cannot filter. Phase 5 adds `actor_admin_id`.
6. **CI does not run the test suite.** `.github/workflows/ci.yml` runs lint, typecheck and build only. The first PR adds `npm test`.
7. **Playwright has no specs.** `playwright.config.ts` points at `./e2e` which has helpers only. Phase 1 adds a chat smoke test; the suite stays optional in CI because it needs Chrome.
8. **`README.md` still says Studio is at `/company/login` on the Materials host.** It moved to studio.curiocrate.org. Fixed in the docs PR of Phase 1.
9. **One unit test fails on `main` today.** `tests/phase2.test.ts` pins the `student_sessions` column list from before migration 0008 added `display_name` (the named-classes work). 86 of 87 tests pass. PR 1a updates the expectation to the current privacy contract (nickname plus the optional, school-approved display name) so CI can run the suite.

---

## 3. Role model for the workspace

| Tier (brief) | Studio roles | Can |
| --- | --- | --- |
| **Admin** | `admin` | Everything. Final-gate kit approval. Team, roles, audit log, Recently deleted, channel deletion, workspace settings. |
| **Staff** | `head_production`, `head_curriculum` | Everything a Creator can, plus: give tasks, approve non-final gates, create and archive channels, publish lessons, manage user groups. |
| **Creator** | `product`, `director_curriculum` | Create and edit kits, BOM, lessons, labs, assets, tasks for themselves and their department; move kits between stages they own; request review; post anywhere they are a member. |
| **Viewer** | `viewer` (new) | Read everything their membership allows: channels they are in, DMs, kits, lessons, tasks, Drive files shared with the workspace. Can post in chat, react, and comment on reviews. Cannot create or change any record. |

Permissions are still named per capability in `roles.ts` (`can(role, perm)`), so a role can be tuned without touching pages.

---

## 4. Architecture (fitted to Next.js 16 on Vercel, Drizzle, Postgres, R2)

### 4.1 Realtime

- **Outbox table `ws_events`** (`id bigserial`, `kind`, `scope` such as `channel:<id>` or `user:<id>`, `payload jsonb`, `created_at`). Every write that others must see (message, edit, reaction, typing, presence, task change, approval) inserts an event in the same transaction.
- **Stream route `GET /api/admin/events`** (Node runtime, `maxDuration = 300`): authenticates the Studio cookie, resolves the scopes the person may read (their channels, their user scope, pipeline), then loops every second: `select … where id > $cursor and scope in (…) limit 500`, writes SSE frames, sends a heartbeat every 20 s, closes before the platform limit. The browser's `EventSource` reconnects with `Last-Event-ID`, so nothing is missed. Vercel Fluid compute runs these connections concurrently inside one instance; a team of this size is far below any limit.
- **Fallback**: if the stream fails twice in a row, the client polls the same endpoint with `?poll=1` every 3 s. Local development and PGlite behave identically because the stream only reads a table.
- **Presence**: `presence` rows (`admin_id`, `status`, `last_seen_at`, `dnd_until`, `custom_text`) touched by the stream heartbeat; "online" = seen in the last 70 s. **Typing**: `kind=typing` events, no table, dropped after 6 s client-side. Old events are pruned (older than 24 h) by the daily cron.
- Why not WebSockets or LISTEN/NOTIFY: Vercel functions are request-scoped, and Neon's pooled endpoint does not support LISTEN/NOTIFY. Why not a third-party realtime vendor: the brief wants no outside tools, and the outbox gives the same latency for this team size.

### 4.2 Storage

- **R2 (existing)** keeps everything uploaded directly: chat files (`chat/…`), avatars, lesson packages, assets (`assets/…`). Presigned PUT from the browser (existing `presignUpload`), presigned GET for downloads, inline image serving through the existing sniffed route pattern.
- **Google Drive (Phase 2)** holds documents. The workspace stores only Drive metadata (`drive_files`: file id, mime, name, owner, modified time, thumbnail link, web links, who attached it, where) and refreshes it when a card is viewed and the cache is older than 5 minutes. No file bytes from Drive are copied into R2.
- **Asset library (Phase 4)**: images, diagrams, SVG and PDF go to R2 with a client-side generated 480 px thumbnail (canvas) uploaded next to the original; videos go to Mux when `MUX_TOKEN_ID/SECRET` are set (Mux encodes and serves HLS with signed playback, as lessons already do), otherwise to R2 with the existing local HLS pipeline in development. Rules: originals are kept untouched; the library stores width, height, duration, bytes, checksum; the same asset can be attached to many lessons; deleting an asset that is in use is refused.
- Dev stand-in stays `.media/` behind signed links; production refuses the stand-in (`cloudRequired`) as today.

### 4.3 Auth

- **Workspace login**: the existing Studio login and sessions, unchanged.
- **Google for Drive**: a second OAuth flow (`/api/admin/google/start`, `/callback`) using the existing PKCE helpers, scopes `openid email https://www.googleapis.com/auth/drive.file`, `access_type=offline`, `prompt=consent`. Tokens live in `google_connections` (one per Studio account); the refresh token is encrypted with AES-256-GCM under a key derived from `SESSION_SECRET`. Access tokens are refreshed server-side and never sent to the browser except as the short-lived token the Google Picker needs (the Picker runs in the browser and requires it).
- **Scope**: `drive.file` only (non-sensitive: basic verification, no security assessment). Files become visible to the app when the person picks them in the Picker or the app creates them. Full Drive scope is not needed for any feature in the brief.
- **Consent screen**: Internal if Curiocrate is on Google Workspace (no verification, scopes not shown). Otherwise External, in Testing until the Studio accounts are added as test users, then verified. Written up in `oauth-google.md` with the current rules and sources.
- **Picker**: needs a browser API key restricted to studio.curiocrate.org and the Picker API, plus the project number as `appId`. Both are environment variables.

### 4.4 Search

- Postgres full-text search, no extra service. Generated columns `search tsvector` on `chat_messages` (body plus file name), `channels`, `content_items` (title, summary, body text), `kits` (name, tagline, description, spec), `tasks` (title, notes), `drive_files` (name), `assets` (name, alt text), each with a GIN index. Queries use `websearch_to_tsquery('english', $q)` so people can type quotes and `-word`. Works on PGlite (tested in the suite) and Neon.
- Filters are SQL conditions: channel, person, date range, `has:file`, `has:link`, `in:kit`, `is:pinned`. The quick switcher (Ctrl/Cmd+K) uses prefix `ILIKE` on names (channels, people, kits, lessons, tasks), which are small tables.
- Permission filtering is applied in the query (channel membership join; content and kits by role), never after the fact.

### 4.5 Notifications

- **In-app**: the existing `notifications` table with new kinds (`mention`, `reply`, `reaction`, `channel_post` when subscribed, `approval_requested`, `approval_decided`, `review_requested`, `comment`, `due_soon`, `scheduled_sent`, `reminder`). Delivered on the event stream, listed in the Activity feed.
- **Per-channel settings** (`channel_settings`: `all | mentions | nothing`, mute until) and **Do Not Disturb** (`presence.dnd_until`, a daily quiet-hours window). DND suppresses push and toast but not the badge.
- **Browser push**: Web Push (VAPID) with the `web-push` package. Service worker `public/sw.js` registered with scope `/admin/`. Subscriptions in `push_subscriptions`. Sent for mentions, DMs and approvals when the person is not active in a tab (presence says away) and not in DND.
- **Email**: Resend (`RESEND_API_KEY`, `EMAIL_FROM`) when configured; in development and tests a local outbox (`.media/outbox/*.eml`) that tests can read. Used for: a digest of unread mentions and DMs (default daily at 8:00 in the person's time zone, choosable off / daily / hourly), new-account invitations, and approval requests.
- **Scheduling**: `scheduled_messages`, `reminders`, `digests` rows have a `due_at`. A `deliverDue()` function runs (a) from the daily cron and (b) opportunistically at most once per 30 s per instance when the event stream or pulse route is hit. Delivery is idempotent (`delivered_at`), so overlap is harmless.

### 4.6 Headers and security

- A second `headers()` rule for `/admin/:path*` and `/api/admin/:path*`: CSP adds `frame-src https://docs.google.com https://drive.google.com https://accounts.google.com`, `script-src https://apis.google.com`, `connect-src https://www.googleapis.com wss://*.livekit.cloud https://*.livekit.cloud`, `img-src https://*.googleusercontent.com https://lh3.googleusercontent.com`; `Permissions-Policy: camera=(self), microphone=(self), display-capture=(self)`. Teacher and student paths keep today's header values exactly; a unit test asserts both.
- Every state-changing route keeps the `sameOrigin` check; server actions keep `requireAdmin(perm)`. New tables with people-specific data are always queried with the actor's id in the predicate.

### 4.7 Huddles (end of Phase 1)

- LiveKit Cloud as the SFU (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`). `livekit-server-sdk` mints a token server-side for `room = huddle:<channel id>`, identity = Studio account id, name and avatar as metadata. `@livekit/components-react` and `livekit-client` in the browser inside the existing chat shell. A `huddles` table records start, end and participants so a channel shows "Huddle in progress" and the Activity feed gets "joined". Screen share uses the browser's display capture (enabled by the Studio-only Permissions-Policy). Without LiveKit keys the button explains what to set; nothing fake is shown.

### 4.8 Google Docs, Sheets and Slides inside the workspace

- Google serves its editors with `X-Frame-Options: SAMEORIGIN`, so the `/edit` editor cannot be framed by another origin (section 7, assumption A9). The brief's "embedded and editable" is delivered as: the document's **live `/preview` embed** inside the workspace (read-only, updates as people edit), and an **Edit** action that opens Google's editor in a sized side window next to the workspace, with the workspace card updating when the window regains focus. The `/edit` URL is tried first in Phase 2 with a real document; if Google allows framing for Workspace-internal documents in the browser, the editor is embedded directly.

### 4.9 Deep links

- Message text is scanned at send and edit for workspace URLs (`/admin/kits/<id>`, `/admin/content/<id>`, `/admin/tasks/<id>`, Drive file URLs, external URLs). Each target is resolved server-side into `link_previews` (title, subtitle, state, thumbnail, fetched at) and rendered as a card from the same component used in kits and lessons. External URLs are fetched with a 3 s timeout, size cap and no credentials; failures render as plain links.

### 4.10 Data model additions (all additive migrations)

`channels`, `channel_members`, `channel_settings`, `user_groups`, `user_group_members`, `message_edits`, `reactions`, `pins`, `saved_items`, `mentions`, `threads` (as `parent_id` on `chat_messages`), `message_files`, `link_previews`, `presence`, `push_subscriptions`, `scheduled_messages`, `reminders`, `huddles`, `ws_events`; `google_connections`, `drive_files`, `drive_attachments`; `kit_stages`, `kit_stage_history`, `kit_approvals`, `kit_specs`, `kit_bom_versions`, task columns and `task_dependencies`, `comments`; `content_items.state`, `content_reviews`, `review_comments`, `standards`, `content_standards`, `assets`, `asset_uses`; `audit_log.actor_admin_id`. Each PR ships its SQL under `drizzle/00NN_*.sql` with the journal and snapshot generated by `drizzle-kit`, applied by the existing `npm run db:migrate` at build. Rollback for every migration is "leave the table, remove the code" because nothing is dropped or renamed.

---

## 5. Phased build plan with acceptance criteria

Each PR: description (`docs/workspace/pr-*.md`), vitest coverage for every library function it adds, a migration note if the schema changes, and the docs it affects. The chat and every existing page stay usable after each PR.

### Phase 1: Chat (7 PRs)

| PR | Scope | Acceptance criteria |
| --- | --- | --- |
| 1a Foundations | `viewer` role and tier mapping; `channels`/`channel_members`; event outbox and SSE route with polling fallback; seeded public channels keep ids `all`, `curriculum`, `production`; read markers on explicit "seen"; CI runs tests. | Existing messages and reads intact (test loads 0006-era rows and reads them through the new path). A message sent in one session appears in another within 1 s (test on the outbox, e2e smoke in Chrome). Viewer cannot call any mutating action except chat send. |
| 1b Channels and DMs | Create public/private channels, join/leave/invite, archive; group DMs; channel info and member list; user groups. | Private channel contents never appear in search, unread or stream for non-members (tests). Group DM of 3+ works end to end. |
| 1c Messages | Threads, mentions (@person, @group, @channel, @here), reactions, edit with history, delete with history, pins, bookmarks, saved items, multiple files per message with previews, rich text (bold, italic, strike, code, code blocks, links, lists, quotes) stored as a safe subset of Markdown and rendered without HTML injection, link previews, deep-link cards. | Rendering tests cover every mark and reject raw HTML. Edit history visible to members; deleted message shows "deleted" with history for admins. Mentions create Activity items. |
| 1d Unread, activity, presence | Unread state per channel and thread, badges, Activity feed replacing the Inbox page (old route redirects), presence and typing, keyboard shortcuts, quick switcher. | Badge counts match a SQL oracle in tests. Presence flips to away after 70 s without a heartbeat. Ctrl/Cmd+K finds channels, people, kits, lessons, tasks. |
| 1e Search | Full-text search over messages and files with filters (channel, from, before/after, has:file, has:link, in thread). | Search results respect membership (tests). Query with quotes and exclusions works on PGlite and Postgres. |
| 1f Notifications | Scheduled messages, reminders, per-channel settings, DND, Web Push, email digest, invitation email, `deliverDue()`. | A scheduled message sends at its time (test with a clock). Push payload sent only when away and not in DND (test with a fake transport). Digest email written to the local outbox in tests with the right items. |
| 1g Huddles | LiveKit voice, video, screen share; huddle state in channel header and Activity. | Token route refuses non-members. Two browsers in the e2e project join the same room (skipped when LiveKit keys are absent, with a clear reason in the report). |

### Phase 2: Google Drive (3 PRs)

| PR | Scope | Acceptance criteria |
| --- | --- | --- |
| 2a Google connection | Per-user OAuth (`drive.file`), token storage, refresh, disconnect; `oauth-google.md`; Studio-only CSP rule. | Connect, refresh after expiry, and disconnect covered by tests against a fake token endpoint. Teacher pages' headers unchanged (test). |
| 2b Attach and upload | Picker to attach existing files anywhere (chat, kits, lessons, tasks); desktop drag-and-drop to a chosen Drive folder; Drive card with title, owner, modified time, thumbnail; "request access" state when metadata fetch returns 403/404. | Cards render from cached metadata when Google is unreachable, with a stale marker. Request-access state shows the owner and a request button. |
| 2c Open inside the workspace | Embedded preview, side-window editing, "Open as Google Sheet" for the parts, codes and results exports. | Export creates a Sheet in the person's Drive with the same rows as the CSV (test against a fake Sheets API). |

### Phase 3: Kit development (3 PRs)

| PR | Scope | Acceptance criteria |
| --- | --- | --- |
| 3a Pipeline | Stages (Idea, Spec, Prototype, Pilot, Production-ready, Launched), stage owners, gates with required approvals, Admin-only final gate, board view, kit discussion channel. | Moving past a gate without approvals is refused (test). Non-admin approval of the final gate is refused. Board shows every kit once. |
| 3b Kit record | Spec sections, version history with BOM snapshots, suppliers and rolled-up cost, assets, Drive files, linked lessons, link to the online kit. | Rolled-up cost equals the sum in tests, including unpriced parts shown as a minimum. Version snapshot is immutable. |
| 3c Tasks | Tasks on kits and lessons, due dates, dependencies, calendar and timeline views, comments; existing to-dos migrate in place. | A task cannot be done while a dependency is open (test). Existing to-do rows appear unchanged with their deadlines. Calendar shows tasks and stage due dates. |

### Phase 4: Curriculum development (3 PRs)

| PR | Scope | Acceptance criteria |
| --- | --- | --- |
| 4a Editor | Section-based lesson and lab editor (objectives, materials, procedure, assessment, teacher notes), autosave, preview using the teacher-site renderer. | Saved body renders on the lesson page identically to the preview (test renders both). |
| 4b Standards and review | NGSS high-school standards bundled with search and filters; draft → review → approved → published; inline comments; publishing with tier (free, subscription, kit purchasers). | Teacher site and students never see non-published items (tests through `gateContent`). Reviewer cannot approve their own draft. |
| 4c Asset library | Shared library with upload, thumbnails, Mux video, usage tracking, compression rules documented. | Asset in use cannot be deleted. Video upload without Mux keys falls back to the local pipeline in development and is refused in production with a clear message. |

### Phase 5: Operations (2 PRs)

| PR | Scope | Acceptance criteria |
| --- | --- | --- |
| 5a Dashboard and search | Unified home: my tasks, mentions, pending approvals, kits by stage, upcoming deadlines; global search across chat, kits, lessons, tasks, Drive. | Each tile's count matches its page. Global search returns typed results with permission filtering (tests). |
| 5b Audit log | `actor_admin_id`, every admin action logged, filters, paging, CSV export, retention note. | Every mutating server action in `/admin` writes an audit row (test enumerates actions). |

---

## 6. Risk matrix

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| A header change for Studio leaks to teacher pages (CSP/Permissions-Policy). | Medium | High (school IT allow-lists, student privacy) | Separate `headers()` rule; unit test asserts teacher-path headers equal today's strings. |
| Chat migration breaks existing messages, reads or DMs. | Medium | High | Public channel ids unchanged; DM channel ids kept and mirrored into `channel_members`; test fixture with pre-migration rows. |
| SSE connections hit the Vercel duration limit and reconnect storms. | Low | Medium | Server closes at 280 s with a retry hint; client backs off exponentially; polling fallback. |
| Google blocks the embedded editor. | High | Medium | Preview embed plus side-window editing (4.8), stated as the delivered behaviour. |
| OAuth consent configured as External without verification caps users at 100 and shows a warning. | Medium | Medium | `oauth-google.md` describes Internal first; External testing mode otherwise; `drive.file` only. |
| Email provider absent on the live site. | High at first | Low | Feature degrades to in-app and push with a settings-page notice; nothing fake is sent. |
| LiveKit keys absent. | High at first | Low | Huddle button explains the missing configuration; everything else unaffected. |
| Full-text search behaves differently on PGlite and Neon. | Low | Medium | Same SQL; tests run on PGlite; a smoke query runs against Neon after deploy via `/api/health?deep=1` (Studio-only). |
| Migrations applied at build time fail and block a deploy. | Low | High | Additive-only migrations; each PR's migration is run against a fresh PGlite in tests and against a Neon branch before merge is recommended in the PR note. |
| The redesign work on the local `redesign` branch is lost or merged by accident. | Low | Medium | Committed locally as `0f4e09b`; not pushed; not a parent of any workspace branch. |

---

## 7. Assumptions

- **A1.** `origin/main` is the live code. Local uncommitted redesign work is superseded by the merged revamp and is preserved on the local `redesign` branch only.
- **A2.** Studio accounts, their passwords, sessions and the login page stay exactly as they are ("keep the saved logins"). No account is migrated or re-created.
- **A3.** The five existing Studio roles stay; `viewer` is added. The brief's four tiers map as in section 3. Viewer may post in chat but cannot change any record.
- **A4.** Final-gate approval = Admin only. Other gates: Staff or Admin. Creators request approvals.
- **A5.** Curiocrate uses Google Workspace, so the OAuth consent screen is Internal. If not, External in Testing with the team as test users, then verified; documented both ways.
- **A6.** `drive.file` plus the Google Picker is enough: the workspace never lists a person's whole Drive; people pick files or upload through the workspace.
- **A7.** Vercel plan is unknown. Nothing relies on more than one daily cron; scheduled delivery piggybacks on live traffic.
- **A8.** Email sends through Resend when a key exists. Until then digests are not sent and the settings page says so.
- **A9.** Google's editors cannot be iframed from studio.curiocrate.org (`X-Frame-Options: SAMEORIGIN`). Delivered as preview embed plus side-window editing; the embedded `/edit` is attempted first with a real file in Phase 2.
- **A10.** Huddles use LiveKit Cloud. Keys are set by the owner; the code ships ready and documented.
- **A11.** Browser support is current Chrome, Edge, Safari and Firefox on desktop; Studio is a desktop tool.
- **A12.** Message rich text is a safe Markdown subset rendered by our own renderer; no HTML is ever stored or rendered from messages.
- **A13.** Tests are vitest against PGlite (the repository's pattern); Playwright e2e specs are added where the behaviour is browser-only (stream, shortcuts, huddle) and are optional in CI because they need Chrome.
- **A14.** All migrations are additive; nothing is dropped or renamed so a rollback is a code revert.
- **A15.** NGSS high-school performance expectations (HS-PS, HS-LS, HS-ESS, HS-ETS) are bundled as a static list with codes and titles; the full statement text is linked to nextgenscience.org rather than copied.
- **A16.** Video compression is Mux's job in production (it already is for lesson videos). Rules for the library: upload the original; Mux produces renditions; the library stores the Mux asset id and poster; in development the local ffmpeg pipeline (720p and 360p HLS) stands in.
- **A17.** PRs are opened by the owner from compare links I provide, with my description files, because the GitHub CLI is not installed and no token is available. I never merge to `main`.
