# Workspace: environment variables

Everything the app already needed is listed in `.env.example` at the repository root (database, storage, sign-in,
video, payments, Curie). This page lists what the workspace adds, phase by phase. Every variable has a safe absence:
the feature explains in the UI what is missing; nothing fake is shown.

## Phase 1a (this PR)

No new variables. The event stream, channels and presence use the existing database.

Relevant existing variables:

| Variable | Why the workspace cares |
| --- | --- |
| `STUDIO_URL` | The Studio host (studio.curiocrate.org). The event stream and all `/api/admin/*` routes live there. |
| `SESSION_SECRET` | Signs the Studio cookie the stream authenticates with. |
| `DATABASE_URL` | Neon. The pooled connection string is fine: the stream reads a table, it never uses LISTEN/NOTIFY. |
| `CRON_SECRET` | The daily cron now also prunes `ws_events` older than a day. |

## Coming in later PRs (planned names)

| Variable | Phase | Purpose |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | 1f | Browser push |
| `RESEND_API_KEY`, `EMAIL_FROM` | 1f | Email digests and invitations |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | 1g | Huddles |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (existing), `GOOGLE_API_KEY`, `GOOGLE_PROJECT_NUMBER` | 2a | Drive sign-in and the Picker |
