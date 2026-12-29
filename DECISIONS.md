# DECISIONS

Defaults chosen while planning the teacher platform (see [PLAN.md](./PLAN.md)). Each says what the brief asked,
what was chosen, and why. Newest last.

## D1. Build on the existing app, not a rebuild (2026-11-23)
The brief allows "Next.js app in /web"-style existing repos. materials.curiocrate.org already has auth, schools,
kits, orders, Stripe, lessons, entitlements and a staff app with tests. Rebuilding would cost weeks and lose tested
behavior. New features are added as vertical slices; existing tables are extended with re-runnable migrations.

## D2. Keep the CSS-modules design system instead of Tailwind + shadcn/ui
The brief says "unless the existing repo dictates otherwise". The repo has a token-based CSS system and its own
accessible components (dialogs, tabs, toasts, switches) used by ~40 pages. Adding Tailwind would mean two systems
side by side. The brief's visual language is applied by replacing the tokens, which restyles every page at once.
Radix primitives are added only where a component is missing (combobox, popover for the command palette).

## D3. Staff admin stays in Studio (studio.curiocrate.org), not `/admin` on the teacher site
Studio already has orders, schools, kits, a kit pipeline, audit log and team tools, on its own domain with its own
session cookie. Keeping staff tools off the teacher site is also safer. The brief's `/admin` features are added there.

## D4. Kit codes stay as a second way to unlock lessons
Schools that buy through a distributor get codes in the box. Orders placed on the site grant the school ownership
directly. Both create the same `entitlements` row, so the lesson unlock rule has one source of truth.

## D5. Sign-in: add Microsoft and email magic link; keep Clever and ClassLink
The brief lists Google, Microsoft and magic link. Clever and ClassLink already work and some districts require them.

## D6. Sales tax configurable, off by default
Open question in the brief (seller of record). Stripe Tax wired but disabled; a manual rate can be set per price
book. TODO before live payments: confirm seller of record and tax treatment.

## D7. Analytics: server-side events in our own `events` table, no third-party tracker yet
Covers every event in the brief and the metrics page without sending teacher data to another company. PostHog
(session recording off) can be added later behind the same `track()` call.

## D8. Lesson source text stored encrypted, shared plans never include it
Pasted lessons are the teacher's. They're encrypted at rest with a per-deployment key, never sent to analytics
(only a hash), and the share link renders our generated plan only.

## D9. Existing student features and data stay exactly as they are (founder decision, 2026-11-23)
The brief says "no student data, ever". The live site already has class codes, student accounts (13+), student
progress and student Curie chats. Decision: **do not delete, drop, rename or migrate any existing table or row, and
do not remove or change any existing student feature.** The "no student data" rule applies only to new features:
- New teacher features (store, planner, inventory, restock) are built in **new tables** alongside the existing ones.
  Existing tables are not altered; where a new feature needs to add information to an existing record, it uses a
  new table that references it.
- The automated "no student data" test checks only new tables and new forms. Tables that existed on 2026-11-23 are
  listed in the test as legacy and are skipped.
- Feature flag `STUDENT_SIGNUPS_ENABLED` (default `1`, today's behavior) pauses new student sign-ups (new student
  accounts and new class-code joins) without deleting anything. Existing students keep working either way.
- **Before any database migration:** a full backup of the production database is taken, and the migration SQL is
  shown to the founders for approval. Migrations run on deploy, so nothing with a migration is deployed until both
  have happened.

## D10. Visual style: keep CurioCrate blue (founder decision)
The brief's green "lab notebook" palette and Space Grotesk/Inter are not adopted. The existing CurioCrate blue
system (Gabarito headings, Lexend body) stays. The brief's layout, interaction, performance, print and
accessibility rules (§7.2 to §7.5) still apply.

## D11. What one kit serves is a per-product setting (founder decision)
Each product has `serves`: `student`, `group` (with group size) or `class_set` (with class size), and price is
always shown per student. For the Luminol pilot one kit serves one student ($4.50; 33 free per pilot school).
Later reusable kits will be class or group sets; refills are priced per student per lab.

## D12. Seller of record, Stripe account and tax in one configuration (founder decision)
For the January 2027 pilot the seller of record is **Connect Key Foundation**, not CurioCrate. Phase 1 runs in
Stripe test mode. Seller name, legal entity, Stripe account and tax settings live together in
`src/config/brand.ts` (`seller`), read from environment variables where they are secrets, so CKF's Stripe account
can be connected and California sales tax turned on before launch, and the seller can later switch to the new
company without code changes.

## D13. Migration 0013 `teacher_profiles` approved; how backups are taken (founder approval, 2026-11-26)
The founders approved the sign-up personalization table (role and organization type per adult account; additive,
no student data). Backup method, chosen by engineering ("do it however, and tell us"): **every deploy that has a
pending migration first takes a full backup automatically** (`scripts/db-backup.mts`, run by `npm run db:migrate`
in the Vercel build). It exports every table in the public schema, all rows, plus the migration journal, gzipped, to
the private file bucket under `backups/db/<time>-before-<migration>.json.gz`. If the backup can't be written, the
build stops and nothing migrates. Neon's point-in-time restore remains the second safety net. A `pg_dump` from a
laptop wasn't possible: Vercel stores the database password as a sensitive value that can't be downloaded.
Restoring: download the file from the bucket, and load each table's rows back (a restore script comes with Phase 1).

## D14. Demo lab for everyone, full lab for owners (founder decision, 2026-11-26)
`/demo` and any lab a teacher doesn't own yet run the short demo (one swab, about a minute) and end on the whole
package. A teacher whose kit is activated or redeemed, or who has a plan, gets the full case, and so do their
classes. Ordering kits needs an account; until the store ships (brief Phase 1) "Order" emails the sales inbox.

## D15. Next.js 16.4.3 to 16.4.6 (2026-11-26)
16.4.3 had a published security advisory and refused to build. 16.4.6 is a patch release on the same line.

## D16. Live Luminol lesson text updated once to the Field Manual (founder approval, 2026-11-26)
The seed only adds missing lessons, so existing lesson rows kept the old dilution text. `scripts/content-sync.mts`
runs once on deploy: full backup first, then it updates title, summary, body, section, minutes, NGSS and captions of
the Luminol lessons by slug. Ids, access tiers, class switches and all student data are untouched. It records
`content.sync:luminol-field-manual-v13` in the audit log and never runs again, so later Studio edits stay.

## D17. Standing approval for the brief's migrations (founder, 2026-11-26)
Migration 0014 approved. For the rest of brief v2 (all phases), the founders approved the needed migrations up
front, without a review per phase. The D9 rules still hold: new tables only, never touching existing tables, rows or
student features, and the automatic backup (D13) runs before every one. Each is listed in CHANGELOG.md.


## D18. School stock is counted in runs (needs founder confirmation)
One run = one student doing the lab once. One Luminol kit serves one student and comes with that student's first
run; each refill adds one more run (D11: refills are priced per student per lab). A class uses a run per student
when its teacher marks the run lesson (A.3, the six-well screen) taught. A school with no kits is offered kits, not
refills. [CONFIRM] whether a kit box's reusable parts serve the same student only, or one student per period (which
would change how many kits a teacher with several periods needs).

## D19. Teacher v2: Teach · Orders · Curie (from the "dead simple" brief)
- The teacher side is three places. Everything else is in the avatar menu. Flag `TEACHER_V2` = all (default) |
  pilot | off; "Use the old view" until `TEACHER_V2_OLD_UNTIL` (2026-12-11), then the link disappears.
- A school cart becomes one school order with one quote per product (quotes hold one product each), so the tested
  quote → PO → invoice flow is unchanged. Only school admins submit; everyone else asks for approval.
- Curie for teachers is separate from the students' Curie.AI (which is unchanged). It proposes, code computes and
  checks, and the teacher confirms. Hazard requests are refused in code before any model sees them; student names
  never reach the model; numbers on action cards come only from code. Model: ANTHROPIC_MODEL (default
  claude-opus-5-5) with server-side refusal fallback; without a key a local stand-in runs the same tools.
- Limits: plans and pilot schools 50 questions a day per teacher (CURIE_TEACHER_DAILY); kit-only teachers 10 a month.
  Chats are deleted after 30 days unless kept; saved plans and handouts stay until deleted.

## D20. Back to the original teacher layout, redesigned; Curie as a corner widget (founder decision, 27 Nov 2026)
The one-screen Teach layout (D19) is switched off. Its code (`/teach`, the teacher lesson view, the `TEACHER_V2` flag
and "Use the old view") was removed on 6 Dec 2026; its tables stay. The original pages (Home, Classes, Library, Orders, Training) are redesigned to `design-system/MASTER.md`:
Soft UI on a bento grid in CurioCrate blue. Curie for teachers is a round button in the bottom-right corner that
opens a small chat card (a sheet on phones), never a full page. School Orders stays, as Orders in the main menu.

## D21. The chemistry labs keep their own look (founder decision, 27 Dec 2026)
The 18 high school chemistry labs came finished, with their own design, and stay exactly as they are: the "CurioCrate
look" rules for online labs don't apply to them. They are stored as built HTML in `labs/chemistry/` and shown in a frame.
Access follows D14: lab 1 (fuel calorimetry) is the kit's one free lab, and the other 17 open with the kit or a plan. Because
of that they are served by a route that checks access, not from `public/`.

## D22. Lab Playground: how it is built (Dec 2026; items marked [CONFIRM] need a founder's yes)
The brief: designers build, simulate, test and publish chemistry labs inside Materials, with a permission toggle,
certification by review, and CPO/Admin approval before anything goes live. Full map: `docs/lab-playground.md`.
- **A lab is data.** One JSON document (`src/lib/lab-studio/spec.ts`) is what the editor writes, the simulation runs,
  reviewers score and students open. Code mode swaps the visual lab for the designer's own JavaScript.
- **Labs run in a sealed frame** (opaque origin, no network), because designers can write code. It can't reach a
  session, a student's data or this site's APIs.
- **The simulation never invents a number.** Without data or a model it answers "Not modelled" and says why.
- **Designers are teacher accounts** with the permission switched on. Student accounts can't be designers.
- **Staff screens live in Studio** (D3): permission, review, decisions, unpublish. Rules are enforced in shared code.
- **[CONFIRM] "CPO" is Studio's Product Officer role.** Head of Production already does everything a Product Officer
  does, so Admin, Head of Production and Product Officer approve. The Heads and Directors of Curriculum review and
  score but don't approve. One line in `src/lib/auth/roles.ts` changes this.
- **[CONFIRM] Revoking certification doesn't take live labs down.** It blocks new submissions and approval of waiting
  ones; each live lab has its own Unpublish.
- **[CONFIRM] Published labs are free tier** unless the approver picks another tier.
- **Migration 0024: new tables only.** D17's standing approval covers brief v2, not this, so a founder approves the SQL
  before it is deployed. Preview builds share the production database: don't deploy a preview of this branch first.
- **The 18 chemistry labs stay as D21 says.** The Playground offers copies of their code as starting points; the finished
  files in `labs/chemistry/` and the way students open them don't change.
