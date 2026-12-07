# Curie.AI: the three AI roles

Source plan: [plan.pdf](plan.pdf) (Dec 4, 2026). How the build was split: [CONTRACT.md](CONTRACT.md).

Curie.AI is three separate AI roles behind one server-side gateway (`src/lib/curie-ai/`):

| Role | Who uses it | Provider | What it does |
| --- | --- | --- | --- |
| **Teacher Integrator** (`lookup`, `planner`) | Teachers (and Curiocrate staff) | Gemini | Lesson mode: the kits that fit one lesson. Year mode: a year plan or pacing guide turned into a weekly kit schedule. |
| **Student Tutor** (`tutor`) | Students, only in classes where the teacher turned it on | NVIDIA | Hints and explanations at the help level the teacher set, locked during tests, with a daily limit and transcripts the teacher can read. |
| **Home screen questions** (`questions`) | Everyone, by account type | NVIDIA | A nightly batch writes questions into a cache; a second pass checks every answer key; staff approve batches. Page loads never call a model. |

The older Curies stay exactly as they were (DECISIONS D9): the student Curie (`src/lib/curie.ts`, `POST /api/curie`)
and the teacher corner widget (`src/lib/curie-teacher/`, Anthropic). The new roles are new code beside them.

## Setting up the keys

Every role has its own key and its own model, so a leak or a runaway bill in one role never touches the others.

| Variable | Role | Where the key comes from |
| --- | --- | --- |
| `CURIE_KEY_LOOKUP`, `CURIE_MODEL_LOOKUP` | Integrator, lesson lookups: a small, fast, **stable** Gemini model | Its own billing-enabled Google Cloud project |
| `CURIE_KEY_PLANNER`, `CURIE_MODEL_PLANNER` | Integrator, year planner: a larger **stable** Gemini model | A different Google Cloud project from the lookup key |
| `CURIE_KEY_TUTOR`, `CURIE_MODEL_TUTOR` | Student Tutor: a science/reasoning model | NVIDIA (see "NVIDIA" below) |
| `CURIE_KEY_QUESTIONS`, `CURIE_MODEL_QUESTIONS` | Home screen questions: a mid-size model | NVIDIA, a separate key from the Tutor's |

Optional: `CURIE_GEMINI_BASE_URL`, `CURIE_NVIDIA_TUTOR_BASE_URL`, `CURIE_NVIDIA_QUESTIONS_BASE_URL` (defaults: the
public Gemini and NVIDIA endpoints; set the NVIDIA ones when you move to an enterprise, partner or self-hosted endpoint).

**On your computer.** Fill in `.env` at the repo root. It is git-ignored (`.gitignore`: `.env*`) and already lists
every name. Leave a line blank and that role runs its local stand-in. Restart `npm run dev` after changing it.

**On the live site.** Vercel → Project → Settings → Environment Variables. Mark each one **Sensitive**. Use different
keys for Production than for Preview and Development (preview builds share the production database, so they must
never use the production keys' quota). Redeploy for a change to take effect.

**Never** put a key in a `NEXT_PUBLIC_` variable, client code, a commit, a chat, an issue, a screenshot or a log. No
route returns a key or any part of one; Studio's status page only says whether a key is set. If a key leaks, revoke it
at the provider first, then set the new one and redeploy.

### All the settings

| Variable | Default | What |
| --- | --- | --- |
| `CURIE_GOOGLE_AGE_CLEARANCE` | unset | Set to `on_file` only once Google's written answer on its under-18 clause is on file. Until then Gemini roles never run live on the production site. |
| `CURIE_NVIDIA_ROUTE` | unset | `ai_enterprise`, `partner` or `self_hosted`. Until one is set, NVIDIA roles never run live on the production site. |
| `CURIE_ROLES_DISABLED` | empty | Comma list of roles to switch off (`tutor,questions`), or `all`. The emergency stop that needs no database. |
| `CURIE_TEACHER_DAILY_LOOKUP` | 100 | Lesson lookups per teacher per day (0 = no cap). |
| `CURIE_TEACHER_DAILY_PLANNER` | 40 | Year-planner model calls per teacher per day. |
| `CURIE_TUTOR_DAILY_EACH` | 30 | Tutor messages per student per day, unless the class sets its own. |
| `CURIE_SCHOOL_MONTHLY_CAP` | 20000 | All model calls for one school in a calendar month. |
| `CURIE_TIMEOUT_MS` | 30000 | Provider request timeout. |
| `CURIE_RETENTION_DAYS` | 30 | How long Tutor transcripts are kept (shared with the older student Curie). |
| `CURIE_TRANSCRIPT_DELETE` | unset | `on` lets teachers (and their school or district admin) delete a class's transcripts. Off until the founders decide; see Open decisions. |

"Production" means `VERCEL_ENV=production` or `REQUIRE_CLOUD=1`.

## Compliance gates (enforced in code, `config.ts` → `liveBlocker`)

A role runs **live** only when its key and model are set and its gate is clear. Otherwise it runs a deterministic
**local** stand-in, so the site still works (and dev and CI never need keys).

- **Google (Gemini).** Google's Gemini API terms bar apps "likely to be accessed by" people under 18. Teachers use the
  Integrator, but the site is a school site, so Gemini stays off in production until Google's written answer is on
  file (`CURIE_GOOGLE_AGE_CLEARANCE=on_file`). Preview and experimental models are refused in production. Use only
  billing-enabled Cloud projects (paid-tier data terms); never send real teacher or student data through AI Studio's
  free tier.
- **NVIDIA.** The hosted API at build.nvidia.com is for prototyping. Serving real students needs NVIDIA AI Enterprise,
  a partner host, or our own NIM deployment, recorded as `CURIE_NVIDIA_ROUTE`.
- **FERPA / SOPIPA.** Curiocrate acts as a school official under the district's direction: data is used only to give
  the service, never to train models, never sold, never used for ads. Each district's data agreement should list the
  AI providers as subprocessors before the roles go live there.

## How student data is protected

- **One door.** Every model call goes through `gateway.ts`. It checks the account type against the access table
  (`policy.ts`), the kill switches, the school's or district's AI setting, the quotas, then scrubs and meters the call.
- **No names, ever.** The gateway scrubs emails, phone numbers, street addresses, IDs, "my name is…", and the known
  names of the teacher, the class roster's display names, and the school and district (`scrub.ts`). A student is
  known to a model only as an anonymous ID (`anon-` + an HMAC), never a name, a class code or a database ID.
- **Files become text first.** Inline PDFs and images are refused by the gateway. Uploaded year plans are turned into
  text on our server, scanned for pupil names, and only then sent.
- **Browser can't choose.** The browser never picks a role, model or provider; the route does.
- **Logs.** Metering (`curie_ai_calls`) keeps role, model, token counts, latency and an opaque actor key, never the
  text. Errors log codes, not prompts or replies.
- **Retention.** Tutor transcripts live in the existing `curie_messages` table and are purged after
  `CURIE_RETENTION_DAYS` by the nightly retention cron. Teachers can read their class's transcripts, with distress
  flags first; deleting them on request waits for the switch below (`CURIE_TRANSCRIPT_DELETE`).
- **Opt-out.** A school or district admin can turn all AI off for their schools (`/api/curie/org-settings`), and staff
  can switch any role off at once in Studio → Curie.AI, or with `CURIE_ROLES_DISABLED`.

## Who can do what (`policy.ts`)

| Account | Integrator | Tutor | Home questions | Studio |
| --- | --- | --- | --- | --- |
| Student (class code or student account) | No | Chat, only if the teacher turned it on | Student set | No |
| Teacher | Lesson and year modes | Preview what the class sees; settings and transcripts for their own classes | Teacher set | No |
| School / district admin | Read-only kit schedules of their teachers, order list | No | Admin set | No |
| Curiocrate staff | Everything, for testing | Test mode | Staff view | Catalog, switches, usage, question review |
| Guest | No | No | Fixed sample set | No |

## How it is built

| File | What |
| --- | --- |
| `config.ts` | Roles, per-role env vars, compliance gates, quotas, `roleStatus()` (never returns keys) |
| `policy.ts` | Account types, capability table, `Actor` |
| `actor.ts` | `currentActor()` from the session; `anonymousId()` |
| `scrub.ts` | Name/ID scrubbing |
| `providers.ts` | Raw Gemini and NVIDIA HTTP calls (fakeable in tests) |
| `gateway.ts` | Authorize → scrub → call → meter |
| `catalog.ts`, `catalog-admin.ts` | The kit catalog the Integrator reads through its two tools (`search_kits`, `get_kit`); every `kit_id` it returns is checked against active catalog rows |
| `integrator-shared.ts`, `integrator-lesson.ts` | Gemini tool loop, structured JSON answers, lesson mode |
| `yearplan*.ts`, `ics.ts` | Year mode: extract, match per week, hard-rule checks, calendar export |
| `tutor.ts`, `tutor-safety.ts` | Tutor: help levels, test lock, limits, distress flagging |
| `questions.ts`, `question-check.ts` | Nightly question batches and answer-key checks |
| `jobs.ts` | Background job queue (year plans, question batches), run by the cron `/api/cron/curie` |
| `org-settings.ts` | School/district AI opt-out |

The model proposes; code decides the facts. Kit names, periods, safety notes, lead times and "owned" all come from the
catalog and entitlements, not from the model.

**Database.** Migration `drizzle/0023_curie_ai.sql` adds new tables only (`curie_kit_catalog`, `curie_ai_switches`,
`curie_ai_org_settings`, `curie_ai_calls`, `curie_class_tutor`, `curie_jobs`, `curie_year_plans`,
`curie_year_plan_weeks`, `curie_question_batches`, `curie_questions`). It changes no existing table. **The founders
must approve the SQL before it is deployed**, and the deploy takes a backup first.

## API

Request and response shapes for each area (for the UI designers):

- [Lesson mode](api-integrator-lesson.md)
- [Year mode: upload a plan, weekly kits, calendar (.ics), school order list](api-yearplan.md)
- [Catalog, kill switches, role status, school/district opt-out](api-catalog-admin.md)
- [Student Tutor: messages, class settings, preview, transcripts, staff test mode](api-tutor.md)
- [Home screen questions: serving, answer checks, Studio review](api-questions.md)

## Open decisions

- **Gemini on the live site:** waiting for Google's written answer on the under-18 clause.
- **NVIDIA production route:** AI Enterprise, a partner host, or self-hosted NIM.
- **Student UI:** the student pages still call the older `/api/curie`. Moving them to the new Tutor
  (`/api/curie/tutor/message`) is a change to an existing student feature (D9), so it needs a founders' decision.
- **The Tutor and the older student Curie share** the class's on/off switch (`classes.curie_enabled`), its daily
  counter and the `curie_messages` table: turning the Tutor on turns the older Curie on too, and transcripts show both.
  Separating them needs a change to an existing table (D9).
- **Deleting transcripts:** the plan says teachers or districts can delete them. Because the two Curies share a table,
  deleting also removes the older Curie's chats in that class, so it is off (`CURIE_TRANSCRIPT_DELETE`) until the
  founders decide. The 30-day purge runs either way.
- **Distress alerts:** a message about self-harm or abuse gets the "talk to a trusted adult; call or text 988" reply
  (the model is never called) and shows first in the teacher's transcripts as urgent. Nobody is emailed or notified
  yet; the plan says this should follow each district's policy.
- **Home questions when AI is off:** a school or district with AI off (or the role switched off) gets no questions at
  all. The hand-written sample set (`src/content/curie-sample-questions.ts`) involves no AI and could be shown instead.
- **Question review backlog:** a unit gets no new nightly batch while its last one waits for staff review (up to 14
  days), so the review queue can't grow without limit. Why a question failed its checks isn't stored; Studio re-runs
  the checks to show reasons.
- **Tutor hazard rules** are cautious and tuned to the Luminol kit ("add more copper", acids, vinegar → "Stop and ask
  your teacher"). Review them as each new kit arrives.
- **Kit catalog fields:** the seed catalog (`src/content/curie-catalog.ts`: CHEM-001 Luminol, PHYS-001 Circuits,
  ENGR-001 Clean Water) was filled in from the existing kit pages. Lead time (10 days), group size and units per kit
  are guesses or blank, and Circuits has no safety notes yet. The editor (Studio → Curie.AI → Catalog) lists every
  guessed field. Circuits and Clean Water are seeded as `draft` (not in the plan, which has only active and retired),
  so the Integrator never recommends them until staff switch them to active.
- **What `class_periods` means:** Luminol is seeded at 6 periods (its whole pacing guide), so a request with 5 periods
  or fewer never gets it. Decide whether it means the whole unit or only the hands-on sessions.
- **Seeding on deploy:** the catalog rows are inserted by `ensureSeeded`, which the deploy runs after migrating, so
  they reach the production database with migration 0023 (insert-if-missing only; staff edits are never overwritten).
