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
