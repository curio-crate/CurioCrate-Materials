# CurioCrate Materials

@AGENTS.md

materials.curiocrate.org: CurioCrate's site for teachers and students (kits, lessons, classes, online labs). Studio, the
staff back office at studio.curiocrate.org, lives in its own repo, **curio-crate/curiocrate-studio** (checked out next
to this one as `../curiocrate-studio`).

## Two repos, one shared core, one deployment

- **This repo owns the shared code ("core")**, listed in `core.json`: the database schema and migrations, `src/lib`,
  content, components, styles and config. After changing core, run `npm run core:sync -- ../curiocrate-studio`,
  then commit and push both repos. Studio's `core:check` fails if its copy is edited or out of date.
- **Studio's pages and APIs** (`src/app/admin`, `src/app/company`, `src/app/api/admin`, `src/app/api/company`) live
  only in curiocrate-studio. Change them there.
- **Only this repo runs migrations.** Studio never does.
- **Deploy both together**: `zsh scripts/deploy.sh`. It builds this repo's `main` plus Studio's pages from Studio's
  `main` as one deployment of the Vercel project curio-crate-materials (`src/proxy.ts` sends each host to its own
  pages). They share one project because their secrets (database, `SESSION_SECRET`) are stored as sensitive in Vercel
  and can't be copied to a second project. Push both repos before deploying.
Plans and decisions: [PLAN.md](./PLAN.md), [DECISIONS.md](./DECISIONS.md).
Curie.AI plan: `docs/curie-ai/plan.pdf`. Never read it whole. Search it first
(`pdftotext docs/curie-ai/plan.pdf - | grep -n -i "<term>"`), then read only the pages you need (Read with
`pages`). Grep can't see inside the PDF itself.

Stack: Next.js 16 App Router, React 19 with the React Compiler lint rules, TypeScript strict, CSS modules with design
tokens (no Tailwind), Drizzle on Neon Postgres (PGlite locally and in tests), Cloudflare R2, Vercel.

## Commands

| What | Command |
| --- | --- |
| Run locally | `npm run dev` (PGlite in `.data/`, no setup) |
| Lint + types | `npm run check` |
| Unit tests | `npm test` |
| Play the Luminol case end to end | `node scripts/audit/case-run.mjs http://localhost:3000/demo <outDir> [1366] [--tap]` (full case: `/labs/luminol-limit … --teacher`) |
| Teacher and student flow | `node scripts/audit/teacher-flow.mjs http://localhost:3000 <outDir>` |
| Re-render the Luminol bench images | `npm run dev`, then `node scripts/labs/render-luminol.mjs http://localhost:3000` |
| Performance budgets | `npm run build && npx next start -p 3006`, then `node scripts/audit/perf.mjs http://localhost:3006` |

## Rules that are not negotiable

- **Never delete, drop, rename or migrate existing tables or rows**, and never remove or change the existing student
  features (class codes, student accounts, progress, student Curie chats). New features get new tables. See DECISIONS D9.
- **Before any migration:** a full production backup, and the founders see and approve the SQL. Migrations run on
  every deploy (`vercel.json`), and preview builds share the production database.
- Every deploy with a pending migration takes a full backup first (`scripts/db-backup.mts`, to `backups/db/` in
  the file bucket); if it can't, nothing migrates. Restore with `scripts/db-restore.mts` into a fresh database.
  The production driver (postgres-js via drizzle) can't send JS arrays, objects or Dates in raw `sql` templates:
  use column helpers (`gte(...)`) or send text with a cast (`${JSON.stringify(x)}::jsonb`).
- Selling: sellers are `entities` (CKF now, the company after separation day); every quote keeps its seller.
  Prices come only from price books. See `src/lib/store.ts`, `pilot.ts`, `plan-sales.ts`, `separation.ts`.
- Curiocrate is **not** a 501(c)(3). Never say it is.
- Work on a branch. Don't force-push. Don't commit secrets (`vercel link` writes `.env.local`; delete it).
- Merging to `main` does not deploy (Vercel Hobby blocks this private repo). Deploy with `zsh scripts/deploy.sh`
  (both repos' `main`, Vercel CLI).

## The teacher side

Home · Classes · Library · Orders · Training, styled to `design-system/MASTER.md` (Soft UI, bento grid, CurioCrate
blue). Before shipping a teacher-page change: `node scripts/audit/teacher-buttons.mjs <url> <dir>` (every link and
key button) and `e2e/a11y-teacher.spec.ts` (axe, both themes). The one-screen "Teach" layout was removed
(DECISIONS D20). Curie for teachers is a corner widget only (`components/curie/CuriePanel.tsx`), never a full page.

**Curie for teachers** (`src/lib/curie-teacher/`): the model proposes, code computes and checks, the teacher confirms.
Write tools only make action cards; numbers on cards come from code (`compute_materials`), never the model. Hazard
requests are refused in code first; student names never go to the model (counts only). Add every new capability to
`evals/curie/cases.json`; `tests/curie-evals.test.ts` runs them against the local stand-in, and before a release run
them live: `npx tsx --conditions=react-server scripts/curie-evals.mts`. Students' Curie.AI (`src/lib/curie.ts`) is a
separate, unchanged feature.

## The chemistry labs keep their own look

The 18 high school chemistry labs (`labs/chemistry/*.html`, listed in `src/content/chem-labs.ts`) are finished, built files.
**Don't restyle or edit them** (DECISIONS D21); the section below doesn't apply to them. `ChemLab.tsx` shows them in a frame,
and `/api/labs/[slug]/app` serves them after checking access, so never put them in `public/`.

## Online labs: the CurioCrate look

Every other CurioCrate online lab works the same way: **a real-looking night bench, and one person telling you what to do.**
Shared pieces: `src/components/labs/fieldkit/`. Reference implementation: `src/components/labs/luminol/`.

**Dumb-proof first.**
- One thing to do at a time: a short heading ("Fill Beaker T"), the character's one-line instruction, one big button.
  The same object pulses with an orange ring and label on the bench. Either works.
- Few words. No explanations, no paragraphs. A line is a few words ("Goggles first. Then gloves."). If a sentence can
  be cut, cut it.
- A wrong tap gets a short reason from the character ("No copper in Beaker T."), never silence.
- Every lab has a "See the kit" button in the corner, linking to the kit in the landing catalog (`/?kit=<slug>#kits`).

**The public demo is a taste, not the kit.** `/demo` runs a short version (about a minute, no forms, no case to
solve) that ends by pointing at the real kit. The full case, page for page with the printed manual, is for classes.

**Theme.** Lab chrome follows the site's light/dark setting: colours only from the `--sx-*` tokens (mapped to `--fk-*`
in `fieldkit.module.css`), fonts from the site (Gabarito, Lexend, JetBrains Mono). Never hard-code white or black text.
Only the bench scene is always dark (it's a lab at night). Check both themes before shipping.

**It looks 3D but runs as 2D.** Chromebooks can't run real-time WebGL well, so no lab uses WebGL at runtime.
- The bench is modelled in three.js (`<lab>/render/bench.ts`) and pre-rendered by `scripts/labs/render-luminol.mjs`
  through the dev-only page `/dev/lab-render`: a wall layer, a bench layer, each changing object as its own sprite
  from the same camera, a close-up of each item, the catalog's top-down flat-lay, and `stage-data.json`.
- The stage (`luminol/Stage.tsx`) glides the camera, drifts while idle, uses parallax, and animates pours and drops.
  Respect `prefers-reduced-motion`. Keep each lab's images under about 1.5 MB. Never hand-edit renders.
- Labels are real HTML text in screen space, never text baked into the render.

**People.** Shaded, full-colour illustrated portraits in one system (`fieldkit/portraits.tsx`).

**Content comes from the printed manual.** Its steps, kit and characters. Don't invent chemistry.

**Speed.** Budgets (PLAN.md §6, throttled mid-tier device): LCP < 2.0 s, INP < 200 ms, CLS < 0.05, first-load JS
< 170 KB gzipped. `/demo` sits near the JS limit, so the full case lives behind `<lab>/full.ts` (tasks, pages, forms,
Curie), which only the full lab (`LabRunner`) imports; the demo must not import it. The bench's wall and bench layers
show full frame from the first paint, before the camera is measured. Measure with `scripts/audit/perf.mjs`.

**Tests.** `<lab>/case.ts` is a pure state machine; `tests/<lab>-case.test.ts` plays the full case and the demo.
`scripts/audit/case-run.mjs <url> <dir> 1366 --tap --theme=light|dark` plays it in Chrome. Run 1366 and 390, both themes.
