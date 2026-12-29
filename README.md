# Curiocrate Materials

Online labs, lessons, videos and teacher training for Curiocrate science kits (grades 4–10).
Live at **materials.curiocrate.org** (Vercel, DNS on Cloudflare; every push to `main` deploys).

## Two sides

| Who | Where | What |
| --- | --- | --- |
| **Curiocrate team** | **studio.curiocrate.org** (`/company/login` → **Studio** at `/admin`), email (or username) + password only. Studio is its own workspace (sidebar, light/dark) on its own host, separate from the teacher site, and is growing into the team's home base: chat with live updates, channels, inbox, to-dos (see `docs/workspace/`) | **Lessons:** one *Create a new lesson* button opens a panel for the details, NGSS codes, the pre-built JavaScript activity (.zip / .html / .js) and its materials (+ Teacher training, + Demo, + Manual, + Teacher manual, + File). Also: materials library, kits, kit codes in bulk (QR sheets, CSV), code lookup, schools, teacher access, sharing alerts, usage, audit log, Team & roles. Everything saved is live immediately. |
| **Teachers** | `/signin` (real Google accounts; Clever and ClassLink too) | Redeem the code from their kit box (unlocks the kit on their own account), open lessons, interactive lessons, manuals, PDFs, captioned videos and labs, create classes, assign work, turn Curie.AI on, subscribe. Download or delete their data at `/account`. |
| **Students** | `/join` with a class code | No account, no name. Open assigned lessons and labs, ask Curie.AI if the teacher enabled it. |

**Studio roles** (Team & roles): **Admin** = everything, including adding people by email and setting roles; **Head of Production** and **Product Officer** = lessons and materials, kits, kit codes, schools and teacher access; **Head of Curriculum** and **Director of Curriculum** = lessons and materials; **Viewer** = reads and chats, changes nothing. Enforced on every page, action and upload route (`src/lib/auth/roles.ts`). The workspace groups them as Admin, Staff, Creator and Viewer (`docs/workspace/00-audit.md`).

Studio login: on a developer's computer the account `CurioCrateAdmin` exists for testing. On the live site the first
account comes from `ADMIN_USERNAME` / `ADMIN_PASSWORD` in Vercel; add more people in Studio → Team.

**Going live** needs four accounts set up by a person: Neon Postgres, a Cloudflare R2
bucket, a Google OAuth client, and the first Studio password. The live site refuses to start without the database and
bucket, so no upload or account can end up on a temporary server disk.

## Run it

```bash
npm install
npm run media:generate   # stand-in PDFs and narrated sample videos into .media/
npm run dev              # http://localhost:3000 (embedded PostgreSQL, no keys needed)
```

Every outside service (database, sign-in, video, files, payments, AI) falls back to a test mode or local
stand-in when its keys are missing. All variables are listed in `.env.example`.

## Curie.AI keys (sensitive: students use this site)

Curie.AI runs three AI roles behind one server-side gateway (`src/lib/curie-ai/`, full guide in
[docs/curie-ai/README.md](docs/curie-ai/README.md)). Each role has **its own key and model**:

| Variable | Role | Provider |
| --- | --- | --- |
| `CURIE_KEY_LOOKUP` + `CURIE_MODEL_LOOKUP` | Teacher Integrator, lesson lookups (small, fast model) | Gemini |
| `CURIE_KEY_PLANNER` + `CURIE_MODEL_PLANNER` | Teacher Integrator, year planner (larger model) | Gemini |
| `CURIE_KEY_TUTOR` + `CURIE_MODEL_TUTOR` | Student Tutor (science/reasoning model) | NVIDIA |
| `CURIE_KEY_QUESTIONS` + `CURIE_MODEL_QUESTIONS` | Home screen questions, nightly batch (mid-size model) | NVIDIA |

**On your computer:** put your keys in the git-ignored `.env` file at the repo root (it already lists the names; leave
a line blank and that role uses its local stand-in). Restart `npm run dev` after editing it.

**On the live site:** set the same names in Vercel → Settings → Environment Variables, marked **Sensitive**, with
different keys for Production than for Preview and Development. Never put a key in a `NEXT_PUBLIC_` variable, in
client code, in a commit, in chat, or in a screenshot. If a key leaks, revoke it at the provider first, then replace it.

Safety rules the code enforces (you don't need to remember them, but don't work around them):

- No key ever reaches the browser; the browser never chooses a role or a model.
- Names, emails, phone numbers and IDs are scrubbed from every request; students are only ever an anonymous ID.
  Uploaded files are turned into text and scanned for pupil names before any model sees them.
- **Gemini stays off on the live site** until Google's written answer on its under-18 clause is on file
  (`CURIE_GOOGLE_AGE_CLEARANCE=on_file`), and preview models are refused in production. Use only billing-enabled
  Google Cloud projects, one per Gemini key; never test with real teacher or student data on AI Studio's free tier.
- **NVIDIA stays off on the live site** until a production route is chosen (`CURIE_NVIDIA_ROUTE=ai_enterprise`,
  `partner` or `self_hosted`); the hosted build.nvidia.com API is for prototyping only.
- Every role can be switched off at once: Studio → Curie.AI, or `CURIE_ROLES_DISABLED=tutor,...` (or `all`).
  Schools and districts can turn all AI off for themselves.
- The Student Tutor is off in every class until the teacher turns it on. Transcripts are kept for
  `CURIE_RETENTION_DAYS` (default 30). Teachers can read them; deleting on request is off until the founders
  decide (`CURIE_TRANSCRIPT_DELETE`, see the guide).

## Check it

```bash
npm run check   # eslint + typecheck
npm test        # unit and integration tests on an embedded PostgreSQL
npm run build
```
