# Teacher side audit (26 Nov 2026)

Brief: make the teacher side dead simple (teacher_v2). This file lists every teacher-facing screen as it was before
the rebuild, every control on it, and what happens to it. Target: cut teacher-facing controls by at least half.

Legend: **K** keep · **M** merge into another control · **S** move to settings (avatar menu) · **D** delete.

## Before: the screens

### Top navigation (every page)

| Control | Fate | Why |
| --- | --- | --- |
| Home | M | Becomes **Teach**. |
| Classes | M | Classes become tabs on Teach. |
| Library | S | Browsing every kit isn't a daily job; the unit list on Teach covers the kit you teach. Avatar menu → "All lessons". |
| Training | M | Training videos move onto each lesson page (collapsed). Avatar menu link kept. |
| Avatar → Account | S | Stays in the avatar menu. |
| (new) Orders, Curie | — | The other two top items. |

### Home `/dashboard` (3 screens of scrolling at 1366×768)

| Control | Fate | Why |
| --- | --- | --- |
| "Welcome back" heading | D | Words with no job. |
| Find a lesson search | M | Curie answers "find me a lesson"; search stays in All lessons. |
| + New class | M | "+ Class" tab on Teach. |
| Your plan card (plan, "Kit lessons are always free", See plans) | S | Avatar menu → My plan. Upsell only when a locked thing is tried. |
| Why you have access | S | Avatar menu → My plan. |
| Your kits chips (Luminol / Circuits / Clean Water, "Not activated", "Coming soon") | M | School kits box on Teach, kits the school has only. |
| Order kits for <school> | M | Orders. |
| Activate a kit (twice) | S | Avatar menu → "Add a kit". |
| Your classes cards (code, students, switched on, finished this week) | M | Class tabs + class code beside them. |
| Pick up where you left off | D | Up next replaces it. |
| Lessons by kit (each kit, "Not activated") | M | The unit list for the class. |
| Getting-started checklist | M | Empty state: one card, "Create your first class". |
| Pilot banner | M | One line under the class tabs until the first class exists. |
| Pilot check-in | K | Shown only when due, as one quiet card. |
| Operator notice (admins, after Feb 26) | K | Legally required, admins only, once. |
| Plan and kits strip | S | Avatar menu. |
| School join code + Copy, members | S | Avatar menu → My school. |
| Quotes list | M | Orders → On the way. |

### Classes `/classes`

| Control | Fate | Why |
| --- | --- | --- |
| Class cards, Create class | M | Tabs on Teach. Page kept for old links (redirects to Teach). |

### Class `/classes/[id]` (four tabs)

| Control | Fate | Why |
| --- | --- | --- |
| Class code, Copy code | M | Beside the class tabs on Teach, one click. |
| Show on the board | M | "Show code" in the class menu on Teach. |
| Lessons tab: a toggle per lesson for every kit, "switched on" counts, standards chips | M | Unit list on Teach: one Share / Unshare per row. Standards collapsed on the lesson page. |
| Students tab (list, remove, pause joining, new code) | S | Class menu (⋯) → Students. |
| Results tab (progress grid, lab results, Curie chats) | M | "See results" drawer on Teach: one grid. Student Curie chats stay reachable from the class page. |
| Settings tab (rename, delete, nicknames, Curie on/off) | S | Class menu (⋯) → Settings. |
| "Switch the kit on for my classes" | M | Share per row; Curie can share a set. |

### Lesson `/lessons/[slug]`

| Control | Fate | Why |
| --- | --- | --- |
| Breadcrumb | D | The unit list is one click away. |
| Body (one long page: steps, materials, safety, teacher notes, explain prompts) | M | Three tabs: **Teach · Prep · Answers**. |
| Lesson tools (copy link, share to Classroom, paste into LMS) | S | Collapsed "Share and download" at the bottom. |
| Standards chips | M | Collapsed at the bottom. |
| "Only teachers see this section" | D | Teacher notes live in Teach and Answers. |
| (new) Present | — | The one primary button. |

### Library `/library`

| Control | Fate | Why |
| --- | --- | --- |
| Kit filter, standard filter, type filter, time filter, search | S | Kept as "All lessons" from the avatar menu; not on the daily path. |

### Account `/account`

| Control | Fate | Why |
| --- | --- | --- |
| You, School, Signs in with, Classes, Kits on your account, subscription, devices, delete account | K | Already the settings page; reached from the avatar menu. |

## Count

| | Before | After (Teach + lesson + Orders, daily path) |
| --- | --- | --- |
| Top-level nav items | 4 + avatar | 3 + school + avatar |
| Controls on the home screen | 31 | 13 |
| Controls on a class (4 tabs) | 24 + one toggle per lesson | merged into Teach |
| Controls on a lesson page | 9 + per-section | 7 |
| Words teachers don't use | Activate, Not activated, switched on, entitlement-ish "Why you have access", Dashboard, Curie.AI, sections, SKU names | replaced (docs/COPY.md) |

Home + class + lesson controls before: 64 (plus one toggle per lesson, 8 for Luminol alone). After: 20. A cut of 69%.

## The five-task test: before

Fresh teacher with one class, Luminol owned, counted by hand on the old view (clicks from the home screen).

| Task | Before | How |
| --- | --- | --- |
| 1. Start the next lesson for Period 2 | 4+ clicks, and the teacher has to know which lesson is next | Classes → Period 2 → Lessons tab (toggles only, no "next") → back to Library → filter kit → open lesson |
| 2. Find and copy the class code | 2 clicks | Class card → Copy code |
| 3. See who finished A.3 | 3 clicks | Class card → Results tab → scroll to the A.3 column |
| 4. Add refills for all my classes to the school cart | not possible | No cart; one teacher's quote at a time, quantity worked out by hand |
| 5. See what our school has ordered and when it arrives | not possible | Home shows only quotes this teacher made |

## The five-task test: after (26 Nov 2026)

Measured in Chrome by `scripts/audit/teach-v2.mjs` (fresh teacher, three classes, Luminol on a trial), clicks from Teach:

| Task | Target | After | Time |
| --- | --- | --- | --- |
| 1. Start the next lesson for Period 2 | ≤ 2 | **2** (Period 2 tab → Teach it) | 1.8 s |
| 2. Find and copy the class code | 1 | **1** (Copy, beside the class tabs) | 0.5 s |
| 3. See who finished A.3 | ≤ 2 | **1** (See results) | 1.0 s |
| 4. Add refills for all my classes to the school cart | ≤ 3 | **3** (A.3 → Prep → Add N … to the school cart); through Curie: **2** (chip → Confirm) | 1.7 s |
| 5. See what our school has ordered and when it arrives | 1 | **1** (Orders) | 0.6 s |

Teach at 1366×768 with one class and six lessons: **no vertical scroll** (checked by the same script).
Screens: `docs/screens/teacher/` (Teach, a lesson, Prep, Orders, Curie at 1366, 390, 768 and 1440, light and dark).
Accessibility: `e2e/a11y-teacher.spec.ts` (axe, WCAG 2.2 AA) passes on every new teacher page in both themes.
Speed (production build, throttled mid-tier profile): Teach LCP 1.1 s, 149 KB of JavaScript.
