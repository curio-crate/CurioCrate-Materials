# Redesign plan: materials.curiocrate.org

Phase 2 of the revamp. Written 16 November 2026. Nothing in this plan is built yet.
It follows from [ux-research.md](./ux-research.md) and from reading the current site's code.

**Status: waiting for your approval.** Section 9 lists five decisions I need from you before building.

## 1. What's wrong today

Found by reading the current pages, not assumed:

| Problem | Where |
| --- | --- |
| Four different ways to sign in, on four pages | `/signin` (teachers), `/join` (class code, plus student account buttons), `/student/signin`, `/student/signup`. The header shows two buttons, "Students" and "Teacher sign in". |
| The dashboard leads with kits; classes sit in a side column | `/dashboard` |
| Several pages have two or three equally loud buttons | Landing page tiles, dashboard header, `/join`, `/demo` |
| There is no library page | `/catalog` and `/labs` only redirect to the dashboard. Search lives inside the dashboard. |
| The class page is one long scroll: code, assignments, roster, results, Curie, settings | `/classes/[id]`, 280 lines |
| Results are a list of lab runs under animal nicknames | `/classes/[id]`. A teacher can't tell who "Curious Otter" is, or who hasn't started. |
| Students have no "to do", no "done" and no progress | `/class` lists what's assigned; nothing records that a student finished anything. |
| Sharing a class is a small code and nothing else | No link, no QR, no projector view |
| The logo has empty alt text | Header, footer, company login |
| Stray numbers when styles don't load | Step numbers and lab controls render as bare "1", "2", "3" |
| Example codes look like real ones | `KQWMTR`, `LMN-7K3D-Q9TX` on the landing page |
| Styles live in three overlapping layers with two naming schemes | `tokens.css` (437 lines), `globals.css` (738), `site.css` (945); `--color-*` and `--sx-*` |
| No landing "blueprint" exists yet | Your brief asks me to review the existing one. There isn't one in the code, so this plan designs it new. |
| No automated tests | The `tests/` and `e2e/` folders were deleted from `main` in the commit "fix of the thingamabob". |

What already works and stays: Google, Clever and ClassLink sign-in, kit codes, the 6 × 35 class limits, per-class
switches, the luminol demo, the legal pages, and the current brand (CurioCrate blue, Gabarito and Lexend).

## 2. Design system

One system for every page under `materials.curiocrate.org`. Studio keeps its own look and is not touched.

It builds on the "kit parts" system already in `design/ui-system.md` (blue brand, pressable "ledge" buttons, 2px
edges). That system is two weeks old and sound; the work is to finish it, name things once, and move every page
onto it.

### Tokens

One file, `src/styles/tokens.css`, one naming scheme. Every token has a light and a dark value.

| Group | Tokens | Values |
| --- | --- | --- |
| Brand | `--brand`, `--brand-fill`, `--brand-text` | #1b7fe8; #1670d4 for filled buttons; #1670d4 light / #6cb2ff dark for blue text |
| Ink | `--ink`, `--ink-soft`, `--ink-faint` | Navy #0b1b3a light / #eef4ff dark, with two softer steps |
| Surfaces | `--bg`, `--surface`, `--surface-tint`, `--surface-deep` | White, white, pale sky #ebf4ff, navy #0b1b3a; dark values #0a1324, #101d35, #0e2142, #102244 |
| Blueprint | `--blueprint-bg`, `--blueprint-line`, `--blueprint-ink` | Deep navy field, fine lines at low contrast, labels at AA contrast. Landing page only. |
| Kit accents | `--kit-luminol`, `--kit-circuits`, `--kit-water` | Teal, indigo, violet. Only to mark "belongs to this kit". |
| Status | `--ok`, `--warn`, `--danger`, each with a tint | Green, amber, red. Only for status. |
| Type scale | `--text-sm` 14, `--text-base` 16, `--text-lg` 18, `--h4` 20, `--h3` 24, `--h2` 32, `--h1` 44, `--display` 60 | Headings Gabarito 700–800; reading text Lexend 400/600; codes JetBrains Mono |
| Spacing | `--space-1` … `--space-9` | 4, 8, 12, 16, 24, 32, 48, 64, 96 |
| Radius | `--r-tag` 8, `--r-control` 12, `--r-row` 16, `--r-panel` 20, `--r-hero` 28 | Grows with the size of the thing |
| Shadow | `--ledge`, `--float`, `--focus` | Solid bottom edge for pressable things; one soft shadow for menus and dialogs; one focus ring |
| Motion | `--fast` 120ms, `--base` 200ms, `--ease` | Everything switches off under "reduce motion" |

**Light and dark.** Follows the device by default, as now. New: a Light / Dark / Match device choice in the account
menu and footer, remembered on the device. Every component is checked for AA contrast in both.

### Components

All in `src/components/ui/`, each used by teacher and student pages alike. A page may not restyle them.

| Component | Notes |
| --- | --- |
| Button | Primary (one per page), secondary, quiet, danger. Sizes sm / md / lg. Loading state built in. |
| Card | Static panel, and a pressable card with the ledge. |
| LessonCard | Title, type, minutes, kit, NGSS tag, and a state: open, locked, assigned, done. The same card in the library, on kit pages and on the student home. |
| ClassCard | Name, students joined, assigned count, new results, and the join code. |
| CodeDisplay | A class or kit code in mono type with a Copy button that confirms "Copied". Large size for projecting. |
| SharePanel | Code, link and QR for a class, a full-screen projector view, and a printable handout. |
| AppShell | Header, navigation, footer. One shell; the links change with who is signed in. |
| Tabs | For the class page. Works by keyboard, and each tab has its own address. |
| Dialog | For confirmations. Focus is trapped and returns to where it was. |
| Toast | "Lesson assigned to Period 3" with Undo where undo is possible. |
| Table | Sticky header, scrolls sideways on small screens. Used for the results grid. |
| Field | Label, hint, inline error. One style for every form. |
| Switch | The per-class lesson toggle. Saves at once and confirms. |
| Filters and Search | Chips for kit, type, standard and time; a search box; a "Clear" link. |
| EmptyState | One sentence on what this is, one button for the next step. |
| Skeleton | Loading placeholder shaped like the content. |
| ErrorState | What went wrong in plain words, and a way out. |
| Progress | "3 of 5 done" bar, and a tick for finished items. |
| Checklist | The first-run steps on the teacher dashboard. |
| DemoBanner | A fixed "Demo: nothing here is saved" strip. See section 6. |
| CuriePanel | The slot for Curie.AI. See section 7. |

A hidden page, `/styleguide`, shows every component in every state in light and dark. It is how I check the system
and how you review it.

## 3. One sign-in

One page, `/signin`, and one "Sign in" button in the header.

```
Sign in to CurioCrate

[ I'm a student ]                      [ I'm a teacher ]

Class code                             Continue with Google
[ A B C D E F ]  Join                  Continue with Clever
                                       Continue with ClassLink
Have a student account? Sign in
```

- The page opens with both choices side by side. On a phone, student is first, because students are the ones
  holding a device with a code to type.
- **Student** asks for one thing, the class code. The next screen confirms "Period 3 Science, Ms. Rivera" before
  joining. Student accounts (13 and over) are a small link underneath.
- **Teacher** shows the three school sign-in buttons. A new teacher goes on to school setup; a returning teacher
  lands on the dashboard.
- `/join` stays as the short address to say out loud. It opens the same page with the student side selected.
  `/join/ABCDEF` and the QR code fill the code in.
- `/student/signin` and `/student/signup` redirect to the new page. Old links keep working.
- After sign-in, one router sends each person to the right home. Nobody picks a destination.

The sign-in logic itself (Google, Clever, ClassLink, the age check for student accounts) is not rewritten. Only
the page in front of it changes.

## 4. Information architecture

One shell for everyone. The header holds the logo, at most four links, and one account menu.

### Not signed in

| Page | Purpose | Primary action |
| --- | --- | --- |
| `/` Landing | Explain the product in one screen | Get started |
| `/demo` | Try a real lab, clearly marked as a demo | Get started |
| `/signin` | The one way in | Join (student) or Continue with Google (teacher) |
| `/plans` | Prices | Subscribe |
| `/privacy`, `/terms`, `/accessibility`, `/schools/it` | Unchanged content, new shell | — |

Header links: How it works, Plans. One button: Sign in. Privacy moves to the footer, where people look for it.

### Teacher

Header links: **Home**, **Classes**, **Library**, **Training**. Account menu: My account, Activate a kit, School
and colleagues, District (district admins only), Light / Dark, Sign out.

| Page | Purpose | Primary action |
| --- | --- | --- |
| `/dashboard` Home | What's happening, what needs me, what's next | The next unfinished setup step; once set up, "Open" on the most recent class |
| `/classes` | All classes, "2 of 6 used" | New class |
| `/classes/[id]` | One class, in four tabs | Depends on the tab, below |
| → Lessons tab | Switch lessons on and off for this class | The switches |
| → Students tab | Who joined, share the class | Share class |
| → Results tab | The student-by-lesson grid | Download |
| → Settings tab | Rename, new code, pause joining, Curie.AI, delete | Save |
| `/library` (new) | Every lesson, lab, video and handout, with search and filters | Open a lesson |
| `/kits/[slug]` | One kit: its lessons in order, what's in the box, standards | Assign to a class, or Activate this kit if locked |
| `/lessons/[slug]` | The lesson, with a brief at the top | Assign to a class |
| `/training` | Teacher training videos | Watch |
| `/redeem` | Enter the code from the kit box. Renamed on screen to "Activate a kit". The address stays, since it is printed in kit boxes. | Activate |
| `/account` | Data, billing, delete | — |

**The dashboard**, top to bottom:

1. A greeting and, for a new teacher, the setup checklist: Activate your kit → Create a class → Share the code →
   Switch on a lesson. It disappears when all four are done.
2. **Your classes**: a card per class with students joined, lessons on, and "3 new results". This is the main
   content of the page.
3. **Pick up where you left off**: the last three lessons opened.
4. **Your kits**: smaller than today, open kits first.

School approval notices and the colleague list move to "School and colleagues", and appear on the dashboard only
when something needs the teacher.

**Assigning** works in two places with the same switch: on the class's Lessons tab (one class, many lessons) and on
a lesson or kit page (one lesson, many classes). Each change saves at once and shows a toast with Undo.

**Results** is a grid: students down the side, assigned lessons across the top, each cell "Not started", "Opened"
or "Done". Selecting a lab cell shows that student's numbers. A "Hide names" switch is there for projecting.

### Student

Header links: **My class** only (plus **Explore** for students with their own account). No account menu for
class-code students; just their name and "Leave".

| Page | Purpose | Primary action |
| --- | --- | --- |
| `/class` Student home | To do, then Done | Start, on the first unfinished item |
| `/lessons/[slug]`, `/labs/[slug]` in work view | The lesson, lab or video, nearly full screen | Mark as done, then Next |
| `/student` Explore | Free lessons for students with their own account | Open |

**The student home**: a large "Up next" card for the first unfinished assigned item, the rest of "To do" as big
cards, a "3 of 5 done" bar, and "Done" below with ticks. If nothing is assigned: "Your teacher hasn't switched
anything on yet."

**The work view**: the header shrinks to a back link, the lesson title and the progress marker. No site
navigation, no footer links. Curie.AI, when the teacher has it on, opens from a button at the side.

### Removed or merged

`/catalog` and `/labs` (now `/library`), `/student/signin` and `/student/signup` (now `/signin`), the "Students"
header button, the duplicate "Redeem a kit code" buttons on the dashboard, and the Privacy link in the header.

## 5. Landing page and the blueprint

The first screen, on a deep blueprint-navy field with a fine grid:

- **Left:** the headline, one supporting line, the primary button **Get started** (to `/signin`), the secondary
  **Try a lab** (to `/demo`), and one true trust line: "Student data is never sold or used for ads."
- **Right:** the blueprint, a schematic of how CurioCrate works, drawn as four connected stations:

```
[ 1 The kit ] ─── [ 2 The lesson ] ─── [ 3 The lab ] ─── [ 4 The results ]
 on the desk        on the board         on Chromebooks     on your dashboard
```

  Each station is a labelled button showing the real thing at that step: the kit's tube art, a real lesson card,
  the luminol lab, a results grid. Selecting a station opens a short panel beside it with two sentences on what the
  teacher does there. A thin line animates along the path once on load.

Working title for the headline: "Hands-on science kits, with the lessons built in." I'll test two or three options
against the real product in the build and show you.

Rules the blueprint follows:

- It explains the product without being touched. All four stations and their labels are visible at rest.
- It works with the keyboard, each station is at least 44px, and the selected station is announced to screen readers.
- Without JavaScript, or with "reduce motion" on, it is a still diagram with all four descriptions shown.
- On a phone it becomes a vertical list of four steps, not a shrunken diagram.
- Everything on it is real. Example codes are visibly labelled "Example".

Below the first screen, each section short enough to skim: how kits and lessons work together (three steps), what
teachers get, what students see, a real lesson and the lab demo, privacy and standards, and one closing Get started.
No testimonials, school counts or outcome claims, because we have none that are real.

## 6. The demo

`/demo` keeps the real luminol lab. To make sure nobody mistakes it for live data:

- A fixed strip at the top of the demo, and of any example on the landing page: "Demo. Nothing here is saved."
- The word "Demo" in the page title and the browser tab.
- Example students are obviously examples, and example codes are labelled "Example".
- The demo never shows the real dashboard layout filled with fake classes.

## 7. Curie.AI

Your brief says to leave room for Curie.AI and not build its backend. One thing to know: **a Curie.AI backend
already exists and is live** on the current site (per-class switch, filters, daily limit, 30-day deletion). I will
not change or extend it.

In the redesign it gets a proper home:

- One switch in the class's Settings tab, off by default, with a one-line explanation.
- One `CuriePanel` slot in the student work view. When the class has it off, students see nothing.
- Both sit behind the existing `features.curie` flag, so it can be hidden everywhere with one setting.

## 8. Student names, email and privacy

Today class-code students are anonymous. You've said we may collect names and email. The plan, kept inside the
limits in section 7 of the research:

- **When joining with a class code**, the student types a first name and last initial ("Maya R."). The teacher
  sees it in the roster and results.
- **No email** is asked of class-code students. Email exists only on a student's own account (13 and over), as now.
- **A per-class "Nicknames only" setting** keeps today's anonymous mode for schools that want it.
- **Progress is recorded** per student per lesson (opened, done), so "to do" and the results grid can work. This is
  a new, small database table.
- **Names never reach Curie.AI's provider.** The existing personal-information filter stays.
- **The Privacy Policy and Terms are updated in the same release**, before the feature is visible. They currently
  promise class-code students are "never asked for a name".
- Under-13s still cannot make their own account.

## 9. Decisions I need from you

| # | Decision | My recommendation |
| --- | --- | --- |
| 1 | **Student names.** First name and last initial at join, with a per-class nickname-only option? Or full names? Or stay anonymous? | First name and last initial. It makes results readable and is the least we need. |
| 2 | **Student Google sign-in.** Let students sign in with a school Google account as a second way into a class? It brings their full name and email from the school. | Not in this revamp. It needs a privacy review of its own, and the code path already covers every student. |
| 3 | **Privacy Policy change.** Collecting names changes what the policy promises, and the policy should have a lawyer's eye before it ships. Do I write the update for you to send for review? | Yes. I write it; the name feature stays switched off until you say the policy is cleared. |
| 4 | **Tests.** A teammate's commit ("fix of the thingamabob") deleted `tests/` and `e2e/` from `main`. Phase 4 needs them. May I restore the old unit tests from history and write new end-to-end tests? | Yes. Please check with your teammate that the deletion wasn't deliberate. |
| 5 | **How it ships.** One long-lived `revamp` branch that I push to after each milestone, merged to `main` only when you approve the whole thing? | Yes. `main` deploys straight to the live site, so nothing half-built should land there. |

## 10. Build order (Phase 3)

Each milestone is pushed to the `revamp` branch when it's done, so you can follow along.

| # | Milestone | What you'll see |
| --- | --- | --- |
| 0 | Baseline | Screenshots, Lighthouse and accessibility scores of today's site, saved to `docs/baseline/` for the before/after |
| 1 | Design system | Tokens, all components, `/styleguide` |
| 2 | Shell and sign-in | New header and footer on every page; the single `/signin`; join by link and QR |
| 3 | Landing page | The blueprint hero and the sections under it; the demo banner |
| 4 | Teacher pages | Dashboard, classes, the tabbed class page, sharing, library, kit and lesson pages, results grid |
| 5 | Student pages | Student home, work view, progress |
| 6 | Clean-up | Remaining pages moved over, old styles deleted, alt text, placeholder text, links |

## 11. Making sure it works (Phase 4)

- **Must not break:** Google, Clever and ClassLink sign-in; kit code activation; 6 classes × 35 students; per-class
  lesson switches. Each gets an end-to-end test before I touch the page it lives on.
- **End-to-end tests (Playwright)** for every flow: teacher signs in, activates a kit, creates a class, shares it,
  switches a lesson on, sees results; student joins by code, link and QR address, opens a lesson, finishes a lab,
  sees progress; class and seat limits; the demo.
- **Accessibility:** axe on every page in light and dark, aiming for no WCAG 2.1 AA violations and a Lighthouse
  accessibility score of 95 or more.
- **Performance:** Lighthouse on the main pages, no worse than the milestone 0 baseline.
- **Sizes:** phone (390), Chromebook (1366 × 768) and desktop (1440), light and dark.
- **Clean run:** no console errors, and a link checker over every page.

## 12. What you get at the end

A before/after summary: screenshots side by side, click counts for the main teacher and student tasks, Lighthouse
and accessibility scores against the baseline, what changed in the data we hold, and anything left undone.

## 13. Not in this revamp

Roster import from Google Classroom, Clever or ClassLink; grade sync to an LMS; live teacher control of student
screens; due dates; any change to Studio; any change to Curie.AI's behavior; new lesson content.
