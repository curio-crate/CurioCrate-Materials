# Changelog

## 2026-12-27 · Lab Playground (needs migration 0024; not deployed)
- Designers build, simulate, test and publish chemistry labs at `/playground`: bench, chemistry, controls and data, steps,
  questions, safety, standards, versions, sharing, comments, and a code mode. 3 visual templates, plus the 18 chemistry labs
  as editable code (DECISIONS D22, `docs/lab-playground.md`).
- Studio turns lab design on per teacher, scores submissions, certifies, revokes, publishes and unpublishes.
- Labs run in a sealed frame with no network. Instruments say "Not modelled" when the simulation can't give a number.
- Migration 0024 only adds 8 tables. A founder approves it and a backup is taken first. Deploy Materials before Studio:
  Studio's lesson pages read one of the new tables.

## 2026-12-27 · Library: every lab with its own materials
- One card per lesson or lab, holding its worksheets, videos and prep lesson. Teacher guides and training sit in one
  "For the whole kit" row.
- Chemistry lab cards list what the lab needs ("What you need"), taken from each lab's own guide. Search finds labs by
  supply, too.
- Kits fold: the first is open, the rest are one line each. Searching or filtering opens every kit with a match.

## 2026-12-27 · High school chemistry labs
- 18 online chemistry labs as a new kit line, "High School Chemistry Labs" (grades 9–12, physical kits still in
  development). They keep their own look (DECISIONS D21). Lab 1 is free; the rest open with the kit or a plan.
- Teachers can switch each lab on for a class. Finishing a lab marks it done and shows in the class results.
- Landing kit sheet: the real number of online labs, no longer also counted as lessons. The public page of a kit other
  than Luminol no longer shows Luminol's safety text.
- No migration. The kit and its lessons are added on the next start, like any new seed content.

## 2026-11-26 · Phase 0 (part)
**Shipped**
- Luminol online lab rebuilt to the Field Manual: copper control, six-well screen, three suspects, Locker 3. Runs as
  pre-rendered 2D (no WebGL), light and dark. Public demo is one swab and ends on the whole package; owners get the
  full lab.
- Landing: kit showroom carousel with detail sheet and order requests; diagrams instead of paragraphs.
- Sign-up asks the role (teacher, principal, district, after-school, other) before the school. New table
  `teacher_profiles` (migration 0013, approved; automatic backup taken first).
- Teacher home shows the plan and which kits are activated. No more trap on the school page.
- Luminol lessons rewritten to A.0-A.5 of the manual (code); a test fails if old dilution wording comes back.
- Plans keep the chosen plan through sign-in. `/redeem` and IT page fixes. Next.js 16.4.6.

**Next**: Phase 1 data model and the quote → PO → invoice flow.

**Open questions for the founders**
1. Update the lesson text already in the live database to the new Luminol lessons? (It edits existing lesson rows,
   not student data. A backup is taken first.)
2. Pilot facts in the brief's §0 (district email domain, CKF legal details, signer).

## 2026-11-26 · Phase 1 (part 1), on branch `phase-1`, waiting for migration approval
**Built**
- Sellers (`entities`: CKF active and default, the company as a placeholder), `price_books`, `skus`, `programs`
  ("ABC Unified Luminol Pilot 2027": 33 free per school, up to 67 more at $4.50, orders Jan 4 – Mar 31),
  `program_schools` (invite code, free used, paid ordered) and `quotes`. Migration 0014: seven new tables only.
- Teachers: "Order kits for <school>" on home → quantity (capped to what the pilot allows, free kits first) →
  quote from the right seller with a PDF (seller's legal name, EIN, signer, net 30, 30-day validity) → PO number
  and file upload → status track. Quotes show on the teacher home.
- Studio: "Quotes and POs" (approve; the kit is attached to the whole school, no codes) and "Pilot" (add schools,
  see free/paid counts and invite codes).
- Fix: the header knew about a new school only after a reload.

**Next in Phase 1**: card checkout on the seller's own Stripe account, invoices from Stripe, pilot invite links
and auto-join by district email domain, pilot welcome page, kit units and code batches, legal pages per entity.

## 2026-11-26 · Phase 1 (part 2)
- Pilot schools own the Luminol kit and get the School plan (until the program's plan date) the moment staff add
  them in Studio: no codes for pilot teachers.
- Invite links (`/pilot/<code>`): one tap joins the school, active straight away. Teachers at another school are
  refused, not moved.
- District email domain per program (Studio → Pilot): teachers from that domain pick their pilot school in one tap
  during setup.
- Pilot welcome on the teacher home: free kits left, unit ready, "Create your first class" or "Order more kits".
- Migration 0015: `programs.email_domain` (column on a table this brief created).

## 2026-11-26 · Phase 1 (part 3)
- Card payment on the seller's own Stripe account (Checkout), and each seller's own webhook
  (`/api/stripe/entity/<ckf|company>`), verified with that seller's secret and handled once. Live keys are refused
  until `STORE_LIVE_PAYMENTS=1` (founder sign-off after a test-mode run).
- Approving a PO sends a Stripe invoice (net 30) from the seller; paying a card quote approves it automatically.
- Fulfilment in Studio: pack (scan or type box serials), ship (carrier and tracking; the teacher is emailed),
  delivered (emailed). The teacher's quote page tracks all five steps.
- Kit boxes (`kit_units`): Studio makes a batch and downloads lid labels as CSV once; codes are random and stored
  hashed. A box code at `/redeem` attaches the kit to the whole school.
- Terms and Privacy name the operator from the seller records, with effective date, change history and a "draft
  for legal review" note (until `LEGAL_REVIEWED=1`).
- Migration 0016: payment and shipping columns on `quotes`, new table `kit_units`.

**Needs setup before cards work**: in Vercel, `STRIPE_SECRET_KEY_CKF` and `STRIPE_WEBHOOK_SECRET_CKF` (test mode
first), and the webhook endpoint `https://materials.curiocrate.org/api/stripe/entity/ckf` in CKF's Stripe.

## 2026-11-26 · Phase 2
- Pilot check-in: once a pilot teacher's class finishes the Luminol lab, four questions appear on their home (ran
  it? setup minutes? anything broken? would you buy refills or more kits?) and one email goes out (daily job).
- Studio → Pilot: the dashboard by school and overall: kits delivered, teachers active, classes, lessons on and
  completed, labs, check-ins (yes/maybe/no), quotes → POs → paid, refills, and the headline: schools that placed
  a paid order. "Download report (CSV)": aggregate only, no names, counts under 10 shown as "<10".
- Refills: `LMN-REFILL` at the pilot price book ([CONFIRM] $3.00 per group per run); same quote → PO flow; they
  don't use the free kit allocation or the 67-kit cap. "Refills" on the teacher home.
- Analytics: server-side `events` (teacher and school ids only) for invite accepted, class created, lesson on,
  lab completed, check-in, quote, PO, paid, refill, kit redeemed, school licence added.
- Delivery emails shipped in Phase 1 part 3.
- Migration 0017: new tables `pilot_checkins`, `events`.

## 2026-11-26 · Phase 3 (part 1)
- Plans: "Start 30-day free trial" (Teacher, no card, once per teacher) with reminder emails at 7 days and 1 day;
  School and District plans by quote (PO or card); approval grants a year of the plan. Pilot schools get Founding
  School prices (50% off) after the pilot ends. New subscription products and the `founding` price book.
- Teacher home: "Why you have access" (kit, plan, pilot, trial, order; until when). School admins see a one-time
  operator-change notice after separation day (accept or decline; recorded per seller and version).
- Studio → Separation day: the checklist, a dry run (audit-logged, changes nothing) and the real run (type
  SEPARATE; refuses while the company record has placeholders). Only switches the default seller for new sales.
- Migration 0018: new table `agreements` (pilot, DPA, terms acceptance per school and seller).

## 2026-11-26 · Phase 3 (part 2)
- `/redeem` step 2: "Add to my classes" (switches the kit's lessons on in every class) and, for school admins,
  "Add to my whole school" (school-wide licence).
- Student Curie.AI stays off at pilot schools until the school has a signed DPA: enforced on the server, in the
  teacher's switch, and on the student pages.
- Studio → Sellers: edit each seller's legal name, address, EIN, signer, versions and Stripe env var names;
  unconfirmed fields are flagged.
- Tests for trials, plan quotes and Founding pricing, separation (dry run, refusal, run, notice), the DPA gate and
  redeem step 2.

- Public kit page (`/kits/luminol` for visitors): the opened kit, price per kit, in the box, what the school
  provides, standards, safety, refills, and a price calculator (students, group size, runs). Signed-in teachers
  still see the kit's lessons there.
- Rate limits (brief §7), shared by every server instance (`rate_limits`, migration 0019), per network address:
  teacher sign-in 60/10 min, class-code joins 120/10 min (a whole class joins from one school network), kit codes
  30/10 min, checkout 20/10 min, student sign-in 60/10 min. Friendly "wait a few minutes" messages.
- Student password reset (13+ accounts): "Forgot your password?" emails a signed link that works for one hour and
  stops working once the password changes; nothing new is stored about the student. Resetting signs out everywhere.
- Privacy Policy and IT page say Clever and ClassLink are available where a district switches them on (they
  were promised as if always on).
- Microsoft sign-in (school and work accounts) behind `MICROSOFT_SIGNIN=1` plus `MICROSOFT_CLIENT_ID` and
  `MICROSOFT_CLIENT_SECRET` (register the redirect `https://materials.curiocrate.org/api/auth/microsoft/callback`).
- Studio two-step sign-in (authenticator app codes, RFC 6238): set up on Studio → My account; after that the
  6-digit code is required at sign-in, and a used code can't be reused. The secret is stored encrypted. Turning
  it off needs the password. Migration 0020: new table `admin_mfa`.
- Studio → View as a teacher: a read-only summary of one teacher's account (school, role, access and why,
  classes with counts, school orders), no student names; every look is in the audit log. Staff can't act as them.
- Restore: `scripts/db-restore.mts` loads a backup from `backups/db/` into a fresh database (e.g. a Neon branch),
  in foreign-key order, refusing any database that already has schools, teachers or orders. Tested once
  end to end (`tests/db-restore.test.ts`): backup → restore → every row back. Daily safety net: Neon's
  point-in-time restore; full exports run before every migration.
- Accessibility: axe (WCAG 2.2 AA) over every public page in light and dark (`e2e/a11y-public.spec.ts`; all 20
  pass). To run it in CI, a founder adds these two lines to the end of `.github/workflows/ci.yml` (the bot's
  token isn't allowed to edit workflows):
  `- name: Accessibility` / `run: npx playwright install chrome && npx playwright test e2e/a11y-public.spec.ts`. Fixed what it found:
  catalog card names that didn't match their text, 10px carousel dots (now 24px targets), dimmed side-slide text
  (now only the picture dims), and white-on-light-blue buttons in dark mode (lab and landing).
- Studio: a black-and-white packing slip per approved order (items, safety sheets, box serials, packed-by line).
- "Order kits for <school>" now opens `/order`: every kit with its price (and free kits left in a pilot), kits or
  refills, and the ones still coming. Each order page links back to it.
- Order page: the total updates as you type (with − / + buttons), using the same math as the quote.
- Per-product "one unit serves": one student, a lab group of N, or a class set of N (DECISIONS D11), set in
  Studio → Products and prices, along with name, prices per price book and "for sale". Luminol is per student,
  as decided for the pilot; the order page, kit page, price calculator and catalog all read the setting.
  Migration 0021: `skus.serves`, `skus.serves_size`. Old "(one lab group)" product names fixed once on deploy.

## 26 Nov 2026: meeting the brief's "done means" (§11)

- **Pilot orders are paid only.** The 33 free kits are the school's allocation, shipped on their own; an order is for
  the paid kits, up to 67. Teachers, the order pages and Studio → Pilot show the school's kit count (33, then 100).
- **The answer is the teacher's to give.** New lesson "A.5 The unit's screen (answer key)", off by default and left
  out of "switch on the kit for my classes". Until a teacher switches it on for a class, that class's students see
  "Wait for your teacher" at the reveal, and "Check again" asks without losing their place. Beakers are 250 mL.
- **Payments by seller.** Card subscriptions go through the current seller's own Stripe account, priced from the
  price book; that seller's webhook handles them. Studio → Quotes can refund a paid order, always through the seller
  who sold it (CKF orders through CKF, even after separation day).
- **Brand in one place.** The product, short and Studio names come only from `src/config/brand.ts` (or `BRAND_*`
  env vars); a test fails if the name is typed anywhere else.
- **Speed budgets measured and met** (`scripts/audit/perf.mjs`, production build, throttled): home, kit page, demo,
  teacher home and order page all under LCP 2.0 s, INP 200 ms, CLS 0.05 and 170 KB of JavaScript. Fixes: a 2 KB logo
  instead of 259 KB (twice per page); the kit photo through `next/image`; the bench shows from the first paint; the
  lab no longer preloads three unused fonts; the demo no longer downloads the full case, its forms, Curie or sound.
- Fix: the demo and lab bench showed only part of the bench (the rest black) since the speed change earlier today;
  the wall and bench layers are no longer capped at the stage's width. A test guards it.

## 26 Nov 2026: the teacher side made simple; Curie for teachers; School Orders

- **Teach** replaces Home and Classes: class tabs and the class code on top, Up next with one "Teach it" button,
  the unit's lessons in order (Taught / Shared / Not started, Share on hover), Ask Curie and School kits beside them.
  Fits one Chromebook screen (1366×768) without scrolling. Results open in a drawer (CSV download). Settings moved
  to the avatar menu. "Use the old view" for two weeks. Controls on the daily path cut from 64 to 20.
- **Lesson pages for teachers**: Present (full-screen slides from the lesson's own steps, questions and safety box),
  then Teach · Prep · Answers. Prep works out what all your classes need from the school's stock and adds it to the
  school cart in one click. Answers holds the answer key and "Show students the reveal".
- **Orders**: one shared cart per school (lines from Prep, Curie or here; clashes never double), Ask for approval /
  Submit order (school admins), On the way (Requested → Approved → Shipped → Arrived), What our school has. Everyone
  in a school order is emailed when it ships and arrives. Invoices for admins only.
- **Curie for teachers**: plans around the teacher's own curriculum ("My teaching"), explains, adapts lessons (safety
  and amount steps locked), makes handouts, shares and schedules lessons and adds to the school cart, always with a
  Confirm button. On every teacher page with "/". 31 evals (evals/curie/), run in CI against a local stand-in.
- Migration 0022 (new tables only): class_lesson_plan, school_cart_lines, school_orders, teacher_context,
  curie_teacher_threads, curie_teacher_messages, curie_teacher_outputs.
- Fixed on the way: the class "+ Class" form stayed open after adding; Share could share the answer key; the Curie
  page didn't send a question that came with the link.

## 27 Nov 2026: the original teacher side, redesigned; Curie in the corner

- Back to Home · Classes · Library · Orders · Training (the one-screen Teach layout is off; DECISIONS D20).
- **Home** is a bento grid: a navy welcome band with your numbers (classes, students joined, lessons on, finished
  this week), class cards, plan and kits, pick up where you left off, lessons by kit, school orders, your school's
  join code. **Class cards** have a badge, the code, students and lessons on, and a status note.
- **Library** groups everything by kit (your kits first), as cards with type, time and standards; one "Activate the
  kit" button per locked kit instead of one per row; a compact filter bar.
- **Class page** header is a navy band with the class code and "Show on the board".
- **Lessons**: a Present button (full screen for the projector); breadcrumb says Home.
- **Curie** is a round button in the bottom-right corner on teacher pages ("/" opens it); it opens a small chat
  card, never the whole screen.
- `scripts/audit/teacher-buttons.mjs` follows every link and checks the key buttons; axe passes on every teacher
  page and the open widget in both themes; speed budgets pass.

## 27 Nov 2026: Curie stays put; order costs; kit box labels

- Curie's corner button no longer scrolls with the page (it renders at the top level, like the catalog popup).
- Orders shows each order's total and price each (school PO or card), the school's running total, and "Free" for the
  pilot's included kits; Home's School orders card shows totals too.
- **Kit box labels** (Studio → Quotes → Kit box labels): making a batch prints labels, 10 per Letter page (4" × 2",
  Avery 5163). Each has the serial as a Code 128 barcode (scanned when packing), a QR that opens the activation
  page with the code filled in, and the code. Serial-only labels can be reprinted for any batch. New dependency:
  bwip-js (barcodes, server-side SVG).
