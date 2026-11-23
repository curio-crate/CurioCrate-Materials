# Workspace: setup for development

The workspace is Studio (`/admin`) grown into Curiocrate's internal home base. It runs inside the same Next.js app as
the teacher and student site, so one checkout runs everything.

## Run it

```bash
npm install
npm run media:generate   # stand-in PDFs and sample videos into .media/ (teacher site)
npm run dev              # http://localhost:3000
```

Without `DATABASE_URL` the app uses an embedded PostgreSQL (PGlite) in `.data/pglite`, migrates it on first connection
and seeds the catalog plus the three public channels. Without `STUDIO_URL`, Studio is served from the same host:
open http://localhost:3000/company/login and sign in as `CurioCrateAdmin` (the development password is in
`tests/team.test.ts`; it only exists on a developer's computer).

## Check it

```bash
npm run check   # eslint + typecheck
npm test        # vitest against a fresh in-memory PostgreSQL per suite
npm run build
```

Workspace tests live in `tests/workspace-*.test.ts` and follow the repository's pattern: `freshDb()` from
`tests/helpers/db.ts`, real library functions, no mocks of the database.

## Where things are

| Area | Code |
| --- | --- |
| Roles and tiers | `src/lib/auth/roles.ts` |
| Channels and membership | `src/lib/team/channels.ts` |
| Messages, read markers, unread | `src/lib/team/chat.ts` |
| Live events (outbox) | `src/lib/team/events.ts`, stream at `src/app/api/admin/events/route.ts` |
| Presence | `src/lib/team/presence.ts` |
| Browser side | `src/app/admin/StudioLive.tsx` (stream, badges, toasts), `src/app/admin/chat/ChatApp.tsx` |
| Migrations | `drizzle/*.sql`, generated with `npm run db:generate` after editing `src/db/schema.ts` |

## Adding a migration

1. Edit `src/db/schema.ts`.
2. `npx drizzle-kit generate --name <what_changed>` writes `drizzle/00NN_<what_changed>.sql`, the journal entry and the
   snapshot. Append hand-written data steps (seeds, backfills) to the same file, separated by `--> statement-breakpoint`.
3. Run `npm test`: every suite migrates a fresh database.
4. Keep migrations additive. Nothing is dropped or renamed, so a rollback is a code revert.
