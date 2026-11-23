# PR 1a: Workspace foundations (roles, channels, live events, read markers)

Branch `workspace/phase-1a-foundations` → `main`. Part of Phase 1 (Chat) in `docs/workspace/00-audit.md`.

## What this PR does

1. **Viewer role and workspace tiers.** `viewer` joins the Studio roles (`src/lib/auth/roles.ts`). `tierOf(role)` maps
   every role onto Admin / Staff / Creator / Viewer; `canEdit(role)` is false only for viewers. Existing roles, labels,
   departments and permissions are unchanged. Team & roles shows Viewer under "Read only".
2. **Channels are rows.** `channels` and `channel_members` (migration 0009). The three original public channels keep
   their ids (`all`, `curriculum`, `production`) and one-to-one chats keep `dm:<a>:<b>`, so every message and read
   marker ever written still belongs to its conversation. The migration seeds the public channels, puts every account
   in them, and creates rows and memberships for existing one-to-one chats. New channels (public or private), group
   chats, join/leave, add/remove members, rename/topic/purpose, archive: `src/lib/team/channels.ts`. The chat page lists
   them; the management UI arrives in PR 1b.
3. **Live events.** `ws_events` is an outbox: sends, deletes, restores, channel changes and presence write a row in the
   same transaction. `GET /api/admin/events` is a server-sent event stream that delivers rows after the browser's
   cursor for the scopes that person may read (their channels, their own scope, everyone). `?poll=1` answers once for
   browsers that can't hold a stream. `StudioLive` opens one stream per tab, updates the sidebar badges from it, and
   lets any component subscribe. Chat shows new messages within a second; the 2-second poll is gone (kept only as the
   fallback when the stream is down).
4. **Read markers only move when a conversation is seen.** Opening a conversation marks it read; the browser also posts
   `POST /api/admin/chat/seen` when the latest message is on screen in a visible, focused tab. A poll never marks
   anything read, so a message that lands while the tab is in the background stays unread.
5. **Unread counts by membership.** `unreadByChannel` joins `channel_members` instead of matching the channel id with
   `LIKE`. Public channels count only once joined (everyone is joined to the three originals).
6. **Presence.** `presence` rows are touched by the stream every 30 s; "online" is seen within 70 s. People can be
   set away, with a status line and Do Not Disturb (used by notifications in PR 1f). The chat sidebar shows a dot.
7. **Housekeeping.** CI runs `npm test`. The one failing test on `main` (`tests/phase2.test.ts`, a column list from
   before migration 0008) is updated. The daily cron prunes events older than a day. README points Studio at
   studio.curiocrate.org.

## Schema and migration plan

- `drizzle/0009_workspace_channels_events.sql`: creates `channels`, `channel_members`, `ws_events`, `presence`, then
  seeds the public channels, memberships for every account, and rows for existing one-to-one chats. Additive only.
- Applied by the existing build step (`npm run db:migrate`) before `next build`. On the embedded database it runs on
  first connection. Rollback: revert the code; the tables can stay (nothing reads them without the code).
- Verified against a fresh PGlite in `tests/workspace-foundations.test.ts`, including a message written before the
  channel row existed.

## Tests

- `tests/workspace-foundations.test.ts` (new): tiers, viewer limits, seeded channels, legacy one-to-one chats,
  private channel isolation (listing, reading, unread, event scopes), channel creation rules, join/leave, archive,
  group chats, event emission on send/delete/restore, scope filtering and ordering, pruning, read markers on open and
  seen but not on poll, viewer posting, presence.
- `tests/team.test.ts`: role list includes `viewer`. `tests/phase2.test.ts`: column list includes `display_name`.
- Full suite: `npm test` passes (103 tests, 13 files).
- End to end against `next dev` (16 Nov 2026): sign in, open `/admin/chat` (200, connection indicator rendered), poll
  fallback returns JSON, a message posted from a second request reached an open stream in 1.1 s including the HTTP
  round trip (3.2 s on the very first request while the dev server compiled the routes), `POST /api/admin/chat/seen`
  ok, the stream answers 401 without the Studio cookie, and the teacher page's `Permissions-Policy` is unchanged.

## Risk and how it is handled

| Risk | Handling |
| --- | --- |
| Existing messages or read markers detached from their conversation | Channel ids are unchanged; the migration backfills rows; a test reads a pre-row message. |
| Stream connections and Vercel limits | Route sets `maxDuration = 300`, closes itself at 280 s, browser reconnects with `Last-Event-ID`; polling fallback after two failures. |
| Teacher and student pages | Untouched: no shared file under `src/app/(site)` changed. |
| Saved logins | `admin_users`, sessions and `/company/login` untouched; new accounts are also joined to the public channels. |

## Deferred to later PRs

Channel management UI, group chat creation UI, threads, reactions, mentions, rich text, search, notifications,
huddles (PR 1b to 1g).
