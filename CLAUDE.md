# CurioCrate Materials

@AGENTS.md

materials.curiocrate.org: CurioCrate's site for teachers and students (kits, lessons, classes, online labs). The same
Next.js app also serves Studio, the staff back office, at studio.curiocrate.org (`src/proxy.ts` splits the hosts).
Plans and decisions: [PLAN.md](./PLAN.md), [DECISIONS.md](./DECISIONS.md).

Stack: Next.js 16 App Router, React 19 with the React Compiler lint rules, TypeScript strict, CSS modules with design
tokens (no Tailwind), Drizzle on Neon Postgres (PGlite locally and in tests), Cloudflare R2, Vercel.

## Commands

| What | Command |
| --- | --- |
| Run locally | `npm run dev` (PGlite in `.data/`, no setup) |
| Lint + types | `npm run check` |
| Unit tests | `npm test` |
| Play the Luminol case end to end | `node scripts/audit/case-run.mjs http://localhost:3000/demo <outDir> [1366] [--tap]` |
| Teacher and student flow | `node scripts/audit/teacher-flow.mjs http://localhost:3000 <outDir>` |
| Re-render the Luminol bench images | `npm run dev`, then `node scripts/labs/render-luminol.mjs http://localhost:3000` |

## Rules that are not negotiable

- **Never delete, drop, rename or migrate existing tables or rows**, and never remove or change the existing student
  features (class codes, student accounts, progress, student Curie chats). New features get new tables. See DECISIONS D9.
- **Before any migration:** a full production backup, and the founders see and approve the SQL. Migrations run on
  every deploy (`vercel.json`), and preview builds share the production database.
- Curiocrate is **not** a 501(c)(3). Never say it is.
- Work on a branch. Don't force-push. Don't commit secrets (`vercel link` writes `.env.local`; delete it).
- Merging to `main` does not deploy (Vercel Hobby blocks this private repo). Deploys are made by hand from a
  `git archive` export of `main`, with the Vercel CLI.

## Online labs: the CurioCrate look

Every CurioCrate online lab has the same signature: **case file + night bench.** A student holding the printed Field
Manual should feel they are in the same world on screen. The shared pieces live in `src/components/labs/fieldkit/`.
The Luminol lab (`src/components/labs/luminol/`) is the reference implementation: copy its structure.

**The frame is the printed manual.**
- Paper `--fk-paper`, ink `--fk-ink`, teal `--fk-teal` / `--fk-deep`, a red stamp colour, all on `.kit` in
  `fieldkit.module.css`. Fixed colours, not themed: a printed manual looks the same in dark mode.
- Type: Archivo (headings, upper case, heavy), Source Serif 4 (reading), IBM Plex Mono (labels, data, captions),
  loaded in `fieldkit/fonts.ts`. Use them in nothing but the labs.
- The manual's running head and section bar on top (`RunningHead`, `SectionBar`), the case number and manual page in
  the foot (`PageFoot`). Every step names the manual page it comes from.
- Boxes, `FIG. n ·` captions, mono eyebrows, the brightness strip and stamps (`Box`, `Fig`, `BrightnessStrip`, `Stamp`).
  Story beats are paper pages that look like spreads of the manual (see `luminol/Pages.tsx`).

**The scene is a dark lab at night.**
- A black epoxy bench, one warm desk lamp, a teal rim light, the unit's evidence wall behind. Reactions that give off
  light must be the brightest thing on screen.

**It looks 3D but runs as 2D.** Chromebooks can't run real-time WebGL well, so no lab uses WebGL at runtime.
- The bench is modelled in three.js (`<lab>/render/bench.ts`) and pre-rendered offline by a script that drives the
  dev-only page `/dev/lab-render`: a far wall layer, a bench layer, and every changing object as its own sprite from
  the same camera, plus a close-up of each item and a `stage-data.json` of sprite boxes and anchor points.
- The stage (`luminol/Stage.tsx`) plays these: a camera that glides between framings and drifts slowly while idle,
  parallax between the wall and the bench, dust in the lamp light, and Web Animations for pours, drops, the sleeve
  and the lights. Respect `prefers-reduced-motion` (no drift, instant moves).
- Keep each lab's images under about 1.5 MB in total (WebP). Re-render after changing the model; never hand-edit images.

**Clear enough that nobody can get lost.**
- Exactly one next action at any moment: the big primary button in the panel, and the same object pulsing with a ring
  and a label on the bench. Either one works.
- Labels are always real HTML text in screen space, mono, upper case, at least 12 px, never text baked into the render.
  The render's own printed labels are decoration; the close-up dialog gives every item's name, amount and purpose.
- A wrong tap gets a reason from a character, in the manual's words (e.g. "Goggles before gloves"), never silence.
- Every action in the scene also has a button route, so the whole lab works with a keyboard or a screen reader.
- Timed waits show a lab clock and say how much faster than real time it runs.

**People.** Each case has its cast (for Luminol: Dr. Mara Okonkwo, Ray Delgado, three suspects, defence counsel), drawn
as shaded, full-colour illustrated portraits in one system (`fieldkit/portraits.tsx`). A new character is a new entry
in `PEOPLE`. Curie.AI is the lab assistant, behind the "Curie.AI" button when the class has it.

**Words come from the printed manual.** Use the manual's text, its section numbers (A.0 to A.5) and its characters'
lines. Don't invent chemistry. Where the manual leaves a number open (e.g. how bright a swab glows), set it in the
lab's case file and say so in a comment.

**The lab is a pure state machine.** `<lab>/case.ts` has no rendering: tasks, the rules a character enforces, and the
results saved for the teacher. `tests/<lab>-case.test.ts` plays the whole case and checks every refusal.
`scripts/audit/case-run.mjs` plays it in Chrome and screenshots every step: run it at 1366 (Chromebook) and 390
(phone) before shipping.
