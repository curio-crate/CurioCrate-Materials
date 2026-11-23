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
