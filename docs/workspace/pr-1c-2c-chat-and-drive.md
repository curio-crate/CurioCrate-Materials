# PRs 1c–1g and 2a–2c: the rest of Chat, and Google Drive

Branch `workspace/phase-1c-messages` → `main`, stacked on PR 1b. Built as one change set: the plan's seven Phase 1
PRs and three Phase 2 PRs, minus 1a and 1b, which were already merged into the branch.

## Chat (Phase 1)

| Area | What is there |
| --- | --- |
| Messages | Threads (side panel, reply counts, followers notified), edit with history (members see it; admins also see deleted messages), delete with history, reactions, pins (per conversation), saved items (private), channel bookmarks, up to 10 files per message with image previews. |
| Rich text | Safe Markdown subset: bold, italic, strike, inline code, code blocks, quotes, lists, links. Parsed into tokens and rendered as React elements; no HTML is ever stored or rendered. Formatting toolbar, Ctrl/⌘+B / I. |
| Mentions | `@person` (autocomplete), `@group` (user groups and `@curriculum`, `@production`, `@admins`), `@channel`, `@here` (online in the last 70 s). Private channels never ping outsiders. |
| Cards | Links to kits, lessons, to-dos, public channels and Drive files become live cards from our own database. Outside pages are fetched once (3 s timeout, 300 KB cap, no cookies, private hosts refused) and cached. |
| Unread and Activity | Unread counts top-level messages only, and muted conversations get no badge. The Inbox becomes **Activity** (`/admin/inbox` redirects), with filters for mentions, threads, reactions, reminders and work. Presence dots, typing indicators. |
| Search | `/admin/search`: Postgres full-text (`websearch_to_tsquery`: quotes, `-word`) over messages and file names, with `in:`, `from:`, `before:`, `after:`, `on:`, `has:file`, `has:link`, `is:thread`, `is:pinned`. Drive files attached in the workspace are matched by name. Membership is applied in the query. GIN index in the migration. |
| Keyboard | Ctrl/⌘+K quick switcher (channels, people, kits, lessons, to-dos), Ctrl/⌘+Shift+F search, Ctrl/⌘+Shift+A Activity, Alt+↑/↓ conversations, ↑ to edit your last message, Esc to close panels, Ctrl/⌘+/ for the list. |
| Later | Scheduled messages (clock next to Send), reminders on any message, a "Scheduled and reminders" list. `deliverDue()` runs from the daily cron and at most every 30 s per instance from the event stream and pulse; each row is claimed before sending, so nothing goes out twice. |
| Notifications | Per-conversation level (everything / mentions only / nothing) and mute for 1 h or 1 day. Do Not Disturb, status text, quiet hours, time zone. Browser push (Web Push, `public/sw.js` scoped to `/admin/`) only when the person isn't in a Studio tab and isn't in DND or quiet hours. Email digest (daily at 8:00 local, hourly, or off) through Resend. |
| Huddles | Voice, video and screen share over LiveKit. The server mints a token for room `huddle:<channel>` after checking membership; the channel header shows who is in. Private conversations get an Activity item when one starts. |

## Google Drive (Phase 2)

- Each Studio account connects its own Google account (My account → Google Drive) with the `drive.file` scope. The
  refresh token is encrypted. See `oauth-google.md` for setup and Google's current verification rules.
- **Attach** existing files with the Google Picker in chat (folder button), on kits and on lessons. **Upload** files from
  the computer into the person's chosen Drive folder: drop them on the kit or lesson panel, or use the composer's
  folder menu. The browser sends the bytes straight to Google through a resumable session our server opens.
- **Cards** show title, owner, last modified and thumbnail. They fall back to the saved copy (marked) when Google can't be
  reached, and show "You don't have access" / "File not found" with **Request access**, which notifies whoever attached it.
- **Open inside Studio**: `/admin/drive/<id>` shows the live preview, the embedded editor where Google allows it, and
  editing in a side window otherwise.
- **Open as Google Sheet** on the parts & pricing catalog and on kit-code orders: the same rows as the CSV, created as a
  Sheet in the person's folder. The CSV routes and the Sheet export share one builder (`src/lib/exports.ts`).
- Homegrown doc/sheet features: none to retire (audit 1.6). The lesson block editor and the parts table stay as
  structured data. Sheets is now one click away for both.

## Security headers

`/admin/*` gets its own CSP (Google Picker scripts, Drive frames and thumbnails, Drive uploads, LiveKit) and
`Permissions-Policy: camera=(self), microphone=(self), display-capture=(self)`. Teacher and student pages keep today's
headers exactly (tested). The school allow-list test now skips Studio-only code, which never runs on school networks.

## Schema

`drizzle/0011_workspace_chat_drive.sql`, additive only. It adds columns to `chat_messages` (thread, edit, mentions, links)
and the tables `message_edits`, `message_files`, `reactions`, `pins`, `saved_items`, `channel_bookmarks`,
`link_previews`, `channel_settings`, `notify_prefs`, `push_subscriptions`, `scheduled_messages`, `reminders`,
`huddles`, `google_connections`, `drive_files` and `drive_attachments`, plus a GIN full-text index. It replaces the
earlier unpushed `0011_workspace_messages`, which was never applied anywhere (the local database stopped at 0010).

## Tests

- `tests/workspace-chat.test.ts`: rich text (every mark, no HTML, unsafe links dropped), threads and followers, edit
  history and admin view of deleted, reactions and viewer limits, pins, saved privacy, bookmarks, multi-file, every
  mention kind with muting and private-channel isolation, link cards (no private names), search with stemming,
  exclusions and filters under membership, quick switcher by role, scheduled delivery exactly once, reminders, push
  only when away and not in DND or quiet hours (fake transport), digest to the outbox, and huddle token refusal and claims.
- `tests/workspace-drive.test.ts` (fake Google): token encryption, connect, refresh after expiry, disconnect and
  revoke, attach rules, no-access and missing states, request access, stale cache when Google is down, resumable upload
  with the browser origin and folder, CSV → Sheet, embed URLs, Studio-only headers.
- `e2e/workspace-chat.spec.ts` (Chrome, two tabs): live delivery, rich text, reaction, thread reply, edit, pin, save,
  search, quick switcher, Activity redirect, account settings.
- Full suite: 138 unit and integration tests pass; lint, typecheck and `next build` are clean.

## Not verified here (needs real keys)

The Google Picker and Drive calls against real Google, Web Push to a real browser, Resend, and two people in a
LiveKit huddle. The code paths are covered with fakes; each needs a quick manual check once its keys are set.
