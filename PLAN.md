# PLAN: materials.curiocrate.org, the teacher platform

Written 23 November 2026 from the brief "Build materials.curiocrate.org: the CurioCrate teacher platform", after
reading the repo at `main` (53fb4e2). Defaults chosen without asking are in [DECISIONS.md](./DECISIONS.md).
**The questions in section 9 need answers before Phase 1 code starts**, because two of them can't be undone.

## 1. Where we start from

This is not an empty repo. materials.curiocrate.org is a live Next.js 16 app (TypeScript strict, App Router,
Drizzle on Neon Postgres, Cloudflare R2, Vercel) with a separate staff app, Studio, at studio.curiocrate.org.

| Brief asks for | Already exists | Keep, change or replace |
| --- | --- | --- |
| Schools, districts, memberships, roles | `organizations` (school/district with parent), `teachers` with one school, `is_org_admin`, pending approval | Keep, extend: many schools per user, the brief's 5 roles |
| Google / Microsoft / magic-link sign-in | Google, Clever, ClassLink (OAuth, sessions, device limit) | Keep; add Microsoft and email magic link |
| Products, kits, price books | `kits`, `kit_parts` (BOM with unit cost, supplier), `kit_versions`; plans in code | Keep kits and BOM; add `skus` and `price_books` |
| Orders, PO, invoices | `orders` (card / PO / distributor / manual), `order_lines`, redemption codes, Stripe Checkout + webhook, entitlements | Keep; add carts, Stripe Invoicing, shipments, allocations |
| Lessons unlocked by owning the kit | `content_items`, tiers, `entitlements`, access checks with tests | Keep; switch the unlock rule to "the school owns the kit" |
| Staff admin | Studio: orders, codes, schools, kits, kit pipeline (idea → launched), curriculum review, ops dashboard, audit log, search, team chat | Keep Studio as the staff app (not `/admin` on the teacher site) and add fulfilment, price books, registry, metrics |
| Lab Planner, safety registry, inventory, restock | Nothing | Build new |
| Student features | Class codes, student accounts (13+, email, birth year), progress, lab results, student Curie chats | **Retire** (see 9.1) |
| Design system | Blue "kit parts" system, Gabarito/Lexend, light and dark | **Restyle** to the brief's tokens (see 9.2) |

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

New or changed tables (Drizzle, one migration per phase, every migration re-runnable):

| Table | Purpose | Notes |
| --- | --- | --- |
| `memberships` | user ↔ school, role (`teacher`, `department_lead`, `school_admin`) | Replaces `teachers.org_id` + `is_org_admin`; migrated 1:1 |
| `users` | rename of `teachers`: name, work email, title, subject, grade band | No other personal fields |
| Staff roles | `staff`, `staff_admin` | Studio's existing roles map onto these; MFA required |
| `price_books`, `prices` | list vs pilot price per SKU, assigned to an organization or school | Pilot book: Luminol $4.50/student |
| `skus` | kit, refill, consumable, reusable; pack size, unit, consumable, hazard class, min grade, SDS file, lead time, active | Kits get a SKU; `kit_parts` keeps the build BOM and cost |
| `kit_components`, `kit_refills` | what a kit contains for the teacher, and which refill restocks it per N students | Separate from the internal BOM |
| `allocations` | free kits per school (pilot: 33 Luminol) consumed by orders | |
| `carts`, `cart_items` | school-aware cart | |
| `orders` (extend), `order_items`, `payments`, `invoices`, `shipments` | card or invoice (PO, net terms), approval, ship status, tracking | Existing `orders` / `order_lines` migrated |
| `materials_registry` | canonical materials: hazards, PPE, disposal, min grade, SDS, substitutes, aliases | Staff-curated in Studio |
| `deny_rules` | materials and conditions the planner refuses for K-12 | Staff-editable |
| `labs`, `lab_materials` | planner results, owned by a teacher, source text private | Source stored encrypted, never shared |
| `inventory_items` | per school: item, qty, location, last counted, low-stock threshold | |
| `calendar_entries` | a teacher's planned labs by date | |
| `standing_orders` | restock schedules: ship date = lab date − lead time | |
| `events` | analytics, keyed to user and school | |
| `audit_log` | exists; extend to orders, roles, inventory | |

Dropped (after 9.1 is answered): `student_sessions`, `student_accounts`, `student_account_sessions`,
`student_progress`, student rows in `lab_runs` and `curie_messages`, `classes` and `class_assignments`.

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

The brief's "lab notebook meets precision instrument": light by default, paper `#FAFAF7`, ink `#111413`,
accent green `#14804F`, Space Grotesk headings and numbers, Inter body, tabular numbers, hairline borders, lucide
icons. Implemented as tokens in `src/styles/tokens.css` replacing the current blue `--sx-*` set, so every existing
component restyles at once. Every text/background pair is checked against WCAG 2.2 AA by a test. Checked so far: accent
`#14804F` on white 4.96:1 and on paper 4.75:1 (pass); all dark-theme pairs pass (accent 9.6:1). Two of the brief's
pairs fail for body text and get darkened by the minimum needed: accent text on the accent tint `#E7F4EC` (4.38:1)
and warning amber `#B4690E` on white (4.23:1).
Screens captured at 390 / 768 / 1366 / 1440 in light and dark into `docs/screens/` after each phase.

## 7. Phases

| Phase | Ships | Builds on |
| --- | --- | --- |
| **0. Foundations** (this week) | Brand config, tokens restyle, memberships and roles, Microsoft + magic-link sign-in, student features retired, tenancy layer + RLS, analytics events, `no student data` schema test, CI with axe and Lighthouse | Existing auth, orgs |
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

## 9. Questions that block Phase 0

1. **Retire the student features?** The brief says no student accounts or data. The live site has class codes,
   student accounts (13+, with email and birth year), student progress, and student Curie chats. Retiring them
   means deleting those tables and any rows in production. That can't be undone.
2. **Visual direction.** The brief's green "lab notebook" palette and Space Grotesk/Inter replace the CurioCrate blue
   and Gabarito/Lexend shipped last week. Confirm the switch (no brand assets were attached).
3. **What is one "kit"?** "$4.50 per student, about $300 per class", "33 free kits per school" and "order 67 more"
   read as one kit = one student's materials (33 + 67 = 100 students). Confirm, because it sets SKU pack sizes,
   allocations and the price calculator.
4. **Seller of record and Stripe account** (the brief's `[FILL]`), and whether sales tax applies. Until then Phase 1
   runs in Stripe test mode.
5. **Pilot launch date** and the **Luminol kit contents with quantities, SDS sheets and lesson files** (also
   `[FILL]`). The repo has an "in the box" list without quantities, and a BOM with costs.
