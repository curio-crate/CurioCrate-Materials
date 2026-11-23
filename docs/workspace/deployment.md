# Workspace: deployment

The workspace deploys with the rest of the app: every push to `main` deploys to Vercel (`vercel.json`). The build runs
`npm run db:migrate` (applies `drizzle/*.sql` to `DATABASE_URL`, then seeds), generates stand-in media, then
`next build`.

## Hosts

| Host | Serves |
| --- | --- |
| materials.curiocrate.org (`APP_URL`) | Teachers and students. Studio paths redirect to the Studio host. |
| studio.curiocrate.org (`STUDIO_URL`) | Studio and the workspace: `/admin`, `/company/login`, `/api/admin/*`. |

Both hosts are domains of the same Vercel project; `src/proxy.ts` routes by host.

## The event stream on Vercel

`GET /api/admin/events` is a long-lived response (server-sent events). It declares `maxDuration = 300` and closes
itself after 280 s; browsers reconnect automatically from their last event id. This needs Fluid compute (the default
for new projects) so many idle connections share an instance. If the project is on the Hobby plan the 300 s default
applies; nothing else to configure.

## Checklist for a workspace release

1. CI green: lint, typecheck, `npm test`, build.
2. Migration in the PR is additive (see `docs/workspace/setup.md`). Optional but recommended: run the build against a
   Neon branch of production first (`DATABASE_URL` of the branch) so the migration is exercised on real data.
3. Merge to `main`. Vercel builds, migrates, deploys.
4. Open studio.curiocrate.org/admin/chat in two browsers; send a message; it appears in the other within a second and
   the sidebar shows "Live".
5. `GET /api/health` on the Materials host still reports `db: postgres`.

## Rollback

Revert the merge commit on `main`. Tables added by the reverted migration stay in place and are harmless; the next
forward deploy reuses them (migrations are idempotent inserts and `CREATE TABLE` statements tracked by Drizzle).
