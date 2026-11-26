# PLAN: materials.curiocrate.org, the teacher platform

Written 23 November 2026 from the brief "Build materials.curiocrate.org: the CurioCrate teacher platform", after
reading the repo at `main` (53fb4e2). Defaults chosen without asking are in [DECISIONS.md](./DECISIONS.md).
The founders answered the section 9 questions on 23 November; their decisions are D9 to D12 in DECISIONS.md and are
reflected below.

## 1. Where we start from

This is not an empty repo. materials.curiocrate.org is a live Next.js 16 app (TypeScript strict, App Router,
Drizzle on Neon Postgres, Cloudflare R2, Vercel) with a separate staff app, Studio, at studio.curiocrate.org.

| Brief asks for | Already exists | Keep, change or replace |
| --- | --- | --- |
| Schools, districts, memberships, roles | `organizations` (school/district with parent), `teachers` with one school, `is_org_admin`, pending approval | Keep as is; add a new `school_roles` table for many schools per user and the brief's roles |
| Google / Microsoft / magic-link sign-in | Google, Clever, ClassLink (OAuth, sessions, device limit) | Keep; add Microsoft and email magic link |
| Products, kits, price books | `kits`, `kit_parts` (BOM with unit cost, supplier), `kit_versions`; plans in code | Keep kits and BOM; add `skus` and `price_books` |
| Orders, PO, invoices | `orders` (card / PO / distributor / manual), `order_lines`, redemption codes, Stripe Checkout + webhook, entitlements | Keep unchanged; new `store_*` tables for carts, invoices, shipments, allocations, linked to `orders` by id |
| Lessons unlocked by owning the kit | `content_items`, tiers, `entitlements`, access checks with tests | Keep; switch the unlock rule to "the school owns the kit" |
| Staff admin | Studio: orders, codes, schools, kits, kit pipeline (idea → launched), curriculum review, ops dashboard, audit log, search, team chat | Keep Studio as the staff app (not `/admin` on the teacher site) and add fulfilment, price books, registry, metrics |
| Lab Planner, safety registry, inventory, restock | Nothing | Build new |
| Student features | Class codes, student accounts (13+, email, birth year), progress, lab results, student Curie chats | **Keep exactly as is** (D9); pause new sign-ups with `STUDENT_SIGNUPS_ENABLED` |
| Design system | Blue "kit parts" system, Gabarito/Lexend, light and dark | **Keep** (D10); apply the brief's interaction, print and performance rules |

Reusing this saves roughly two of the brief's four phases. The 3D Luminol lab and the online labs stay, as
teacher-facing demos of the lesson.

## 2. Architecture

- **One app, two hosts** (unchanged): teacher site at materials.curiocrate.org, staff at studio.curiocrate.org.
- **Brand in one file**: `src/config/brand.ts` holds product name, logo paths, domains, support email, legal entity
  and seller of record. `src/lib/legal.ts` reads from it. A test fails if the product name appears anywhere else.
- **Data access**: every query that reads school data goes through `src/lib/tenancy.ts`, which takes the signed-in
  user and a school id and checks membership. Postgres row-level security as a second layer (Neon supports it); the
  app connects as a role that can't bypass it. Tests prove a teacher can't read another school's labs, inventory,
  orders or invoices.
- **Money** in integer cents, from price books only. **Times** in UTC, each school stores its IANA time zone.
- **AI**: Anthropic API, `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), tool use with a JSON schema, zod
  validation, streamed. The model only extracts; all quantities, totals, prices and stock come from tested code.
- **Styling**: stay on the existing CSS-modules design system and Radix-free components, restyled with the brief's
  tokens, instead of adding Tailwind + shadcn (see DECISIONS D2).

## 3. Data model

**Only new tables** (D9). Existing tables are not altered; new tables reference them by id. Every migration is
re-runnable, and none is deployed before a production backup and founder approval.

| New table | Purpose | Notes |
| --- | --- | --- |
| `school_roles` | user (existing `teachers`) ↔ school (existing `organizations`), role `teacher` / `department_lead` / `school_admin` | Alongside `teachers.org_id`, which keeps working |
| `teacher_profiles` | title, subject, grade band for a teacher | Nothing else personal |
| `price_books`, `price_book_prices`, `price_book_assignments` | list vs pilot price per SKU, assigned to an organization or school | Pilot book: Luminol $4.50/student |
| `skus` | kit, refill, consumable, reusable; `serves` (student / group / class set, D11), pack size, unit, hazard class, min grade, SDS file, lead time, active | References existing `kits` for kit SKUs |
| `kit_components`, `kit_refills` | what a kit contains for the teacher, and which refill restocks it per N students | Separate from the internal BOM in `kit_parts` |
| `allocations` | free kits per school (pilot: 33 Luminol) consumed by orders | |
| `carts`, `cart_items` | school-aware cart | |
| `store_orders`, `store_order_items`, `store_invoices`, `store_shipments`, `store_approvals` | the new checkout: card or invoice (PO, net terms), approval, ship status, tracking | Each links to the existing `orders` row it creates, so codes, entitlements and Studio keep working |
| `materials_registry`, `deny_rules` | canonical materials and K-12 refusals | Staff-curated in Studio |
| `planner_labs`, `planner_lab_materials` | planner results, owned by a teacher, source text private | Named to avoid the existing `lab_runs` |
| `inventory_items` | per school: item, qty, location, last counted, low-stock threshold | |
| `calendar_entries`, `standing_orders` | planned labs, restock schedules | |
| `events` | analytics, keyed to teacher and school | |

## 4. Product surface

**Teacher site** (materials.curiocrate.org)

| Route | What it is |
| --- | --- |
| `/` | Marketing, with the live mini-planner as the hero |
| `/plan` | Lab Planner, works signed out (3 plans/day/IP) |
| `/labs/[id]` | A saved plan: materials, prep timeline, safety card, print, share |
| `/kits`, `/kits/[slug]` | Catalog and kit page (Luminol first) with price calculator |
| `/lessons/[slug]` | Lesson, unlocked when the school owns the kit |
| `/cart`, `/checkout`, `/orders/[id]` | School-aware cart, card or invoice, confirmation |
| `/app` | Teacher home: Next up, Needs attention, My labs, Quick actions |
| `/app/inventory` (+ count mode) | School inventory, phone count mode |
| `/app/restock` | Standing orders, department view and approvals |
| `/app/school` | Colleagues, roles, billing contacts, PO defaults, year-end summary |
| `/schools`, `/privacy`, `/terms`, `/safety`, `/accessibility` | Info pages |

**Studio** (studio.curiocrate.org) gains: order pipeline new → approved → packed → shipped → delivered with packing
slips and tracking; products, SKUs, kits, price books, allocations; materials registry and deny rules; schools and
users with audit-logged read-only impersonation; metrics.

## 5. The Lab Planner pipeline

1. Input: pasted text, PDF, DOCX or Google Doc export, or a CurioCrate lesson; class size, groups (default size ÷ 4),
   periods, grade. Draft autosaved locally.
2. Sanitize, cap at 20,000 characters, hash. Cache by hash + parameters.
3. Extraction (tool use, schema-validated): materials with qty per group, unit, consumable, setup steps, phase
   timing, safety notes, suggested NGSS PEs, confidence and a reason for every `null`. The lesson text is wrapped as
   data; the model has no tools beyond returning the schema.
4. Match each material to the registry: exact, alias, then fuzzy (trigram) with a threshold; unmatched kept.
5. Math (pure, unit-tested): consumables = per group × groups × periods × (1 + buffer), reusables = per group ×
   groups; convert units; round up to SKU pack sizes.
6. Inventory check, then safety check (registry status per material; deny rules block ordering).
7. Missing list mapped to SKUs and priced from the teacher's price book.
8. Stream to the UI: the table skeleton first, rows as they resolve.

## 6. Design

CurioCrate blue stays (D10): the existing token system, Gabarito headings, Lexend body, light and dark. From the
brief we take the interaction and quality rules: tabular numbers in tables and quantities, 100 ms responses,
skeletons that match the final layout, a command palette, inline validation, autosaved planner drafts, print
stylesheets, and the performance budgets. The brief's green palette is not used; the contrast findings below are kept
for reference. Every text/background pair is checked against WCAG 2.2 AA by a test. Checked so far: accent
`#14804F` on white 4.96:1 and on paper 4.75:1 (pass); all dark-theme pairs pass (accent 9.6:1). Two of the brief's
pairs fail for body text and get darkened by the minimum needed: accent text on the accent tint `#E7F4EC` (4.38:1)
and warning amber `#B4690E` on white (4.23:1).
Screens captured at 390 / 768 / 1366 / 1440 in light and dark into `docs/screens/` after each phase.

## 7. Phases

| Phase | Ships | Builds on |
| --- | --- | --- |
| **0. Foundations** (this week) | Brand and seller config, `STUDENT_SIGNUPS_ENABLED`, school roles, Microsoft + magic-link sign-in, tenancy layer, analytics events, `no student data` test for new tables, CI with axe and Lighthouse | Existing auth, orgs |
| **1. Pilot-ready store** | SKUs, price books, allocations (33 free per pilot school), Luminol kit page with calculator, lesson unlock by school ownership, cart, card checkout, invoice + PO via Stripe Invoicing, approval step, order emails (Resend), Studio fulfilment pipeline, privacy/terms/safety pages, seed: 5 pilot schools | Orders, Stripe, entitlements, Studio |
| **2. Lab Planner** | Registry + deny rules in Studio, extraction, math, matching, streaming result, prep sheet print, anonymous trial with limits, save and share, order what's missing | Phase 1 cart |
| **3. Inventory and restock** | Inventory + phone count mode, auto-add on delivery, low-stock, standing orders, reminder emails, department approvals | Phase 1 orders |
| **4. Department and growth** | Invites and referral links, department dashboard, year-end summary, Curie adaptation tools, metrics page | Events from Phase 0 |

Phase 1 must be live before the pilot date. Each phase ends deployed, tested, screenshotted, with a CHANGELOG entry.

## 8. Risks

- **Deploys are blocked.** Vercel's Hobby plan won't deploy this private organization repo from GitHub; the last
  deploy was made by hand with the Vercel CLI. Before schools pay through the site this needs Vercel Pro (or the repo
  moved). Recommended before Phase 1.
- **Preview builds share the production database.** They ran draft migrations against it once already. Preview
  needs its own `DATABASE_URL` before Phase 0 migrations land.
- **Two people in one codebase.** Cris owns Studio's workspace features. Phase 1's Studio fulfilment work touches
  his `orders`, `ops` and `pipeline` modules; agree the split first.
- **Payments live without a seller of record or tax answer** (9.4). Phase 1 runs in Stripe test mode until settled.

## 9. Decisions and what's still open

Answered on 23 November (DECISIONS D9 to D12): student features and data stay untouched; CurioCrate blue stays; what
one kit serves is a per-product setting (Luminol pilot: one student, $4.50); Connect Key Foundation is the seller
of record, Phase 1 in Stripe test mode, seller and tax in one configuration.

Still open, not blocking Phase 0:
1. **Pilot launch date** (the brief's `[FILL]`).
2. **Luminol kit contents with quantities, SDS sheets and lesson files.** The repo has an "in the box" list
   without quantities, and a BOM with costs.
3. **How to take the production backup** before each migration: from the Neon console (Backup & restore, or a
   branch), or by `pg_dump` using the production `DATABASE_URL`, which needs your permission to read it.

## 10. Brief v2 (26 Nov 2026): run the pilot and the business

The founders' second brief replaces section 7's order of work. Audit: [AUDIT.md](./AUDIT.md). Every schema change is a
new table (D9), backed up automatically before it runs (D13) and shown to the founders first.

| Phase | Ship by | What | Status |
| --- | --- | --- | --- |
| 0 | Dec 4 | AUDIT.md; §2 fixes; Luminol lessons and demo match the Field Manual; content-check test | Lab, demo, lessons (code), content test, plan carry-through, `/redeem` text, IT page, join page: done 26 Nov. Lesson text in the live database: waiting on the founders (it edits existing rows). |
| 1 | Dec 18 | `entities` (CKF, company), `programs`, school details, `agreements`, `price_books`, `skus`, `allocations`, `kit_units`, `licenses`; quotes (PDF) → PO upload → staff approval → invoice from CKF's Stripe; card checkout; Studio fulfilment and code batches; legal pages per entity | Next |
| 2 | Jan 4 | Pilot check-ins, pilot dashboard, refills, delivery emails, dry run per school | |
| 3 | Feb 19 | Store, trials, school/district plans, `/redeem` step 2 (add to classes or whole school), separation-day tool tested on a copy | |
| 4 | Feb 26 | Staff run separation; company entity live | Staff, not engineering |

Phase 1 data model (all new tables; every money row in integer cents with `entity_id` fixed at creation):
`entities`, `programs`, `program_schools`, `agreements`, `price_books`, `price_book_prices`, `skus`, `allocations`,
`kit_units` (serial, hashed code, status), `licenses` (source: kit / plan / program), `quotes`, `store_orders`,
`store_order_lines`, `invoices`, `payments`, `shipments`, `refunds`. Existing `orders`, `entitlements` and
`redemption_codes` keep working; new orders link to them by id. Before Phase 1: preview deploys need their own
database (AUDIT "found" #1), and live payments need Vercel Pro and founder sign-off.
