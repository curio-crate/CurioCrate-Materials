# Workspace: environment variables

Everything the app already needed is listed in `.env.example` at the repository root (database, storage, sign-in,
video, payments, Curie). This page lists what the workspace adds. Every variable can be left unset safely: the feature
says in the UI what is missing, and nothing fake is shown.

## Already used

| Variable | Why the workspace cares |
| --- | --- |
| `STUDIO_URL` | The Studio host (studio.curiocrate.org). The event stream, `/api/admin/*` and the Google callback live there. |
| `SESSION_SECRET` | Signs the Studio cookie, and is the key the Google refresh tokens are encrypted under. |
| `DATABASE_URL` | Neon. The pooled connection string is fine: the stream reads a table and never uses LISTEN/NOTIFY. |
| `CRON_SECRET` | The daily cron prunes `ws_events` and runs `deliverDue()` (scheduled messages, reminders, digests). |

## Added (Phase 1 and 2)

| Variable | Feature | Without it |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:…`) | Browser push | No push. Generate with `npx web-push generate-vapid-keys`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email digests | No email on the live site; in development emails go to `.media/outbox/*.eml` (`EMAIL_OUTBOX_DIR` overrides). |
| `LIVEKIT_URL` (`wss://…livekit.cloud`), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Huddles (voice, video, screen share) | The Huddle button explains what to set. Set `LIVEKIT_URL` at build time too (it goes into the Studio CSP). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Drive connection | My account says Drive isn't set up. |
| `GOOGLE_API_KEY`, `GOOGLE_PROJECT_NUMBER` | Google Picker (attach existing files, choose a folder) | Uploads from the computer still work; picking existing files doesn't. |

See `oauth-google.md` for the Google Cloud setup.
