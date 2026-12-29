# Curie.AI build contract (for the parallel build)

Source plan: `docs/curie-ai/plan.pdf` (Dec 4, 2026). Read it. This file says how the code is split, so five builders
can work in one checkout at once without stepping on each other.

## Ground rules (from CLAUDE.md / DECISIONS.md, not negotiable)

- **Student data is sensitive.** No name, email, school or student id ever reaches a model. Learners are identified to
  a model only by `anonymousId(actor)`. Uploaded teacher text is scanned for pupil names first. Every outgoing text
  goes through the gateway, which scrubs it again.
- **D9:** never alter, drop or rename existing tables or rows; never change existing student features. The old student
  Curie (`src/lib/curie.ts`, `POST /api/curie`) and the teacher Curie widget (`src/lib/curie-teacher/`, Anthropic) stay
  exactly as they are. The new roles are new code beside them.
- **No new tables, no new migrations.** Migration `0023_curie_ai` already has every table (see `src/db/schema.ts`,
  section "Curie.AI gateway"). If you truly need a column, stop and say so in your final report instead.
- `tests/no-student-data.test.ts`: no column or table name in a new table may match `/student|pupil|dob|birth/i`.
- postgres-js can't send JS arrays, objects or Dates inside raw `sql` templates: use drizzle column helpers
  (`gte(col, date)`), or send text with a cast (`${d.toISOString()}::timestamptz`, `${JSON.stringify(x)}::jsonb`).
- Never touch `.env` (the owner's keys). Never log a key, a prompt containing user text, or a model reply with
  user text in it. Errors may log ids and codes only.
- Next.js 16 here differs from what you know: read `node_modules/next/dist/docs/` before writing route handlers or
  pages (e.g. `RouteContext`, `PageProps`, `after` from `next/server`).
- UI: other people are designing the UI. Build APIs and library code with tests. Only build a page where this
  contract says so, and keep it plain and functional with existing components and tokens (no new colours).
- Every service works with its key missing: when the gateway returns `null`, run a deterministic local stand-in
  (and call `recordLocal(role, actor)`). Tests never hit the network: use the stand-in, or
  `setTransportForTests()` from `providers.ts` to fake Gemini/NVIDIA responses.

## Foundation (done, in `src/lib/curie-ai/`; don't rewrite, extend only if your area needs it and say so)

| File | What |
| --- | --- |
| `config.ts` | Roles `lookup`, `planner` (Gemini), `tutor`, `questions` (NVIDIA); per-role key/model env vars; compliance gates (Google under-18 clearance, NVIDIA production route, no preview models in prod); `quotas`; `roleStatus()` |
| `policy.ts` | Account types `student`, `teacher`, `school_admin`, `staff`, `guest`; capability matrix; `Actor`; `actorCan()`; `questionAudience()` |
| `actor.ts` | `currentActor()` from the session cookies; `anonymousId(actor)` |
| `scrub.ts` | `scrub(text, { people, places })`, `mentionsAny(text, known)` |
| `providers.ts` | `geminiGenerate`, `nvidiaChat`, `stripThinking`, `setTransportForTests` (types `GeminiRequest`, `GeminiContent`, `NvidiaRequest`, `ChatMessage`) |
| `gateway.ts` | `authorize(actor, capability, role?)` (throws `CurieError`), `callGemini(role, actor, req, known)`, `callNvidia(role, actor, req, known)` (both return `null` = use the stand-in), `recordLocal`, `curieErrorResponse(e)`, `SYSTEM_ACTOR`, `roleEnabled`, `orgAiEnabled`, `usageSince` |
| `catalog.ts` | `searchKits`, `getKit`, `validKitIds`, `catalogRows`, `ownedKitIds(orgId)`, `CATALOG_TOOLS`, `runCatalogTool`, `scoreKit` |
| `jobs.ts` | `enqueue(kind, refId)`, `runJob(jobId, handler)`, `dueJobs(kinds)` |
| `src/lib/rate-limit.ts` | buckets `curieLookup`, `curieYearPlan`, `curieTutor` (call `allow(bucket, actor.key)`) |

Route pattern (every Curie.AI route):

```ts
if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);   // state-changing routes
const actor = await currentActor();
try { await authorize(actor, "integrator.lesson", "lookup"); } catch (e) { return curieErrorResponse(e); }
if (!(await allow("curieLookup", actor.key))) return json({ error: "slow_down" }, 429);
```

A student who calls an Integrator endpoint gets 403 from `authorize`. That is a required test in every area.

## Areas and file ownership

Each builder owns only these paths (plus a test file `tests/curie-ai-<area>.test.ts` and a short API doc
`docs/curie-ai/api-<area>.md`). Don't edit anyone else's files. If you need something from another area, code
against the export named here; it is being written at the same time.

**A. catalog-admin**: `src/lib/curie-ai/catalog-admin.ts`, `src/lib/curie-ai/org-settings.ts`,
`src/app/admin/curie-ai/**` (Studio pages: catalog editor, kill switches, role status, usage), `src/app/api/admin/curie-ai/**`,
`src/app/api/curie/org-settings/route.ts` (school/district admin turns AI off), `src/content/curie-catalog.ts` +
`ensureCurieCatalog(db)` seed, `tests/curie-ai-foundation.test.ts` (tests for the foundation files above).
Studio sidebar entry: add one link, nothing else, in the sidebar file.

**B. integrator-lesson**: `src/lib/curie-ai/integrator-lesson.ts`, `src/lib/curie-ai/integrator-shared.ts`
(the Gemini tool loop + JSON schema helpers; C imports `geminiToolLoop` from it),
`src/app/api/curie/integrator/lesson/route.ts`.

**C. integrator-yearplan**: `src/lib/curie-ai/yearplan.ts` (must export `runYearPlanJob(job: Job): Promise<void>`
and `purgeYearPlans()` if any retention applies), `src/lib/curie-ai/yearplan-extract.ts` (docx/pdf/text),
`src/lib/curie-ai/yearplan-validate.ts` (pure hard-rule checks), `src/lib/curie-ai/ics.ts`,
`src/app/api/curie/integrator/year-plan/**`, `src/app/api/curie/schedules/**` (school admin read-only + order list).

**D. tutor**: `src/lib/curie-ai/tutor.ts`, `src/lib/curie-ai/tutor-safety.ts`, `src/app/api/curie/tutor/**`
(message, class settings for teachers, preview), `src/app/api/admin/curie-ai/tutor-test/route.ts` (staff test mode).

**E. questions**: `src/lib/curie-ai/questions.ts` (must export `scheduleNightlyBatches(now?)` and
`runQuestionBatchJob(job: Job): Promise<void>`), `src/lib/curie-ai/question-check.ts` (answer-key checks),
`src/content/curie-sample-questions.ts` (fixed guest/admin sets), `src/app/api/curie/questions/route.ts`,
`src/app/api/admin/curie-ai/questions/**` (staff review/approve).

The orchestrator owns: `src/app/api/cron/curie/route.ts`, `vercel.json`, the retention cron, `.env.example`,
`README.md`, `docs/curie-ai/README.md`.

## Checking your work

- `npx vitest run tests/curie-ai-<area>.test.ts` (and `tests/no-student-data.test.ts`).
- `npx eslint --max-warnings=0 <your files>`.
- `npm run typecheck`: other builders are editing at the same time, so fix only errors in your own files.
- Don't run `npm run dev`, `next build`, or Playwright (the others share this checkout). Don't commit, branch or stash.
