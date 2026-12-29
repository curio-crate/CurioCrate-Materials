# AUDIT: what the brief says is live vs. what the code does

Checked on 26 November 2026 against `main` @ 4b9b452 (deployed the same day) and the live site.
Each finding from the brief's §2 is marked **confirmed**, **wrong** or **fixed**, with where in the code. New
findings the brief missed are at the end. Repos: this one holds both sites (materials and Studio are one Next.js
app, split by host in `src/proxy.ts`), so "both repos" is one repo.

## The stack, as it really is

| Area | What the code has |
| --- | --- |
| App | Next.js 16.4.6 App Router, React 19, TypeScript strict, CSS modules + tokens. Two hosts: materials and studio. |
| Database | Drizzle ORM. Neon Postgres in production, PGlite locally and in tests. 14 migrations (`drizzle/`), run on every deploy by `vercel.json`, now with an automatic full backup first (`scripts/db-backup.mts`, DECISIONS D13). Preview deploys share the production database. |
| Files | Cloudflare R2 (S3 API) with presigned links (`src/lib/storage.ts`). |
| Video | Mux when configured; otherwise MP4 from R2 (`src/lib/video.ts`). |
| Sign-in | Google OAuth with PKCE. Clever and ClassLink are written (`src/lib/auth/providers.ts`) but marked "phase 2" and not offered. Students: class code, or email + password for 13+. Studio: username + password, separate cookie. |
| Payments | Stripe Checkout for the three subscriptions only (`src/app/api/subscribe`, `src/lib/subscriptions.ts`), one set of keys from env, local stand-in without keys. |
| Orders | `orders`, `order_lines`, `redemption_codes`, `entitlements` exist; staff create orders in Studio and codes are generated at once (`src/lib/orders.ts`). No customer-facing checkout. |
| Deploys | Vercel Hobby. Git pushes don't deploy (private org repo); deploys are made with the Vercel CLI from a `git archive` of `main`. |

## §2 findings

| # | Finding | Status | Evidence / note |
| --- | --- | --- | --- |
| 1 | No pilot and no seller of record | **Confirmed**, partly started | `src/config/brand.ts` has a `seller` block (D12) but nothing uses it. No entities, programs, allocations. Terms/Privacy name `LEGAL_NAME` ("Curiocrate") with a "Last updated" date but no entity details or change log. |
| 2 | You can't buy kits or refills | **Confirmed** | Only subscriptions. Since 26 Nov the catalog's "Order" sends a quote request email (D14); no quote document, no PO upload. |
| 3 | Payments are test mode only | **Confirmed** | One `STRIPE_SECRET_KEY`; no per-entity keys or webhooks. |
| 4 | Plan choice is lost on Plans | **Confirmed** | `plans/PlanCta.tsx`: every signed-out button is `/signin?next=/plans`. |
| 5 | Luminol content out of date | **Confirmed** for lessons; **fixed** for the lab | `src/content/lessons.ts` still describes the dilution experiment (14 matches: "Find your limit", "Cerritos Science Museum", "gem gallery"). The online lab and demo were rebuilt to the 6-well screen on 25-26 Nov. |
| 6 | Demo bench never loads; title twice | **Fixed** (26 Nov) | The lab is now pre-rendered 2D, no WebGL (`src/components/labs/luminol/`). The demo page title was rewritten. |
| 7a | Raw meta text in the body on /signin and /join | **Wrong** (not reproduced) | Served HTML has the meta tags in `<head>` only. Likely a text-extraction tool reading `<title>`/`<meta>`. |
| 7b | `next-size-adjust` meta is empty | **Wrong** (not a bug) | It's Next.js's font marker; an empty `content` is how Next ships it. |
| 7c | "Loading" text left on home | **Wrong** (by design) | `src/app/(site)/loading.tsx`: screen-reader-only text inside the loading skeleton. |
| 7d | Sign-in inputs may not render | **Not reproduced** | The class-code and student forms render in the audit runs (`scripts/audit/teacher-flow.mjs`). |
| 8a | IT page promises Clever/ClassLink; sign-in offers Google only | **Confirmed** | Providers exist but are hidden (`phase: 2`). |
| 8b | No "Forgot password" for students | **Confirmed** | No reset flow anywhere for student accounts. |
| 8c | No under-13 explanation | **Confirmed** | `/join` doesn't explain why under-13s use class codes only. |
| 8d | Google icon has no alt text | **To check in Phase 0** | Icon is decorative next to the text "Continue with Google"; needs `alt=""` + visible text. |
| 9a | `/redeem` says "Step 1 of 2"; step 2 never appears | **Confirmed** | `redeem/page.tsx:28`. |
| 9b | Real-looking example code | **Confirmed** | `redeem/page.tsx:72` shows `LMN-7K3D-Q9TX-2MPR`, which matches the real code format. |
| 9c | A kit code serves one teacher | **Confirmed** | `src/lib/redeem.ts` writes the entitlement with `teacherId` set; `src/lib/access.ts` only shares entitlements across a school when `teacherId` is null. |
| 10 | Appearance control has no selected state | **Wrong** | `SiteFooter.tsx` sets `aria-pressed`, and `SiteFooter.module.css:112` styles it. Re-check on the live site in both themes. |
| 11a | Mux listed as "always needed" and "to add" | **Confirmed** | `src/lib/domains.ts:18-19` mark `stream.mux.com`/`image.mux.com` `required: "always"` while video falls back to R2 without Mux. |
| 11b | Literal "DATABASE_URL, e.g. Neon" | **Confirmed** | `src/lib/env.ts:57`. |
| 11c | No hosting regions named | **Confirmed** | Nothing in the IT page or domains list. |

## Found that the brief doesn't mention

1. **Preview deploys share the production database.** Already caused one failed migration. Preview needs its own
   database before Phase 1's migrations (high risk).
2. **Vercel Hobby can't deploy this repo from Git**, and the database password can't be pulled locally. Fine for now;
   Vercel Pro (or moving the repo) before live payments.
3. **A teammate's test fails on `main`** (`tests/workspace-chat.test.ts`, digest email), so the suite isn't green.
4. **Kit records are seeded from code** (`src/content/kits.ts`, `ensureSeeded`) on every deploy; product data for the
   store must move to the database (Studio-editable) without breaking the seed.
5. **Brand name is hard-coded** in many places (`grep -ri curiocrate src | wc -l` is in the hundreds); `brand.ts` exists
   but is used by `legal.ts` only.
6. **No rate limits** on `/api/join`, sign-in or `/redeem` beyond the redeem failure counter in `src/lib/redeem.ts`.

## What this means for the plan

Phase 0 (by Dec 4) is mostly content and small fixes: the Luminol lessons (§5), the §2 items marked confirmed above,
and the content-check test. Phase 1 is the big one: entities, programs, kit units and school licences, the quote →
PO → invoice flow, and per-entity Stripe. All schema changes are new tables or new columns on new tables (D9), each
backed up automatically before it runs (D13) and shown to the founders first.
