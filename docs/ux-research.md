# UX research: what the best education sites do

Phase 1 of the materials.curiocrate.org revamp. Written 16 November 2026.

**How this was done.** I read the public pages and official help documentation of twelve products, plus the FTC's
COPPA guidance. I could not sign in to any of them, so everything here comes from what they document publicly, not
from clicking through their logged-in screens. Where a claim rests on a third-party write-up, it says so. Sources are
listed at the end.

**How to read the tables.** Each row is one pattern: what it is, where it appears, whether CurioCrate should adopt it
and how urgently.

- **P0**: build it in this revamp. The site is worse without it.
- **P1**: build it in this revamp if time allows, otherwise straight after.
- **P2**: worth doing later. Not part of this revamp.
- **No**: doesn't fit a kit-based classroom product, or creates a privacy problem.

Our model is different from most of these products in one way that matters: a teacher owns a physical kit, the kit
unlocks a small set of lessons, and a class works through them over a few weeks. We are not a library of thousands
of items and we are not a daily-practice app. Patterns were judged against that.

## 1. From login to "students are working"

The best products get a teacher from sign-in to a room of working students in three steps: pick a class, pick
something, show the code.

| Pattern | Where | Adopt? | Priority |
| --- | --- | --- | --- |
| **The class code is shown big, on demand.** Clicking the code opens a full-screen view to project. | Google Classroom ("Display class code", "Full screen"), Gizmos (code opens a large overlay), Pear Deck (code reopens the join instructions) | Yes. Our code is on the class page but small, and there is no projector view. | P0 |
| **Three ways to share one class: code, link, QR.** The link and QR carry the code, so nobody types. | Google Classroom (code + invite link), Pear Deck (code + permanent link), Blooket and Seesaw (QR) | Yes. A link and QR that open the join page with the code filled in. | P0 |
| **Printable join handout.** One page with the address, the code and the QR. | Gizmos (printable student handout), Seesaw (printable class poster) | Yes. Cheap to build and teachers tape it to the wall. | P1 |
| **Assign from where the content is.** An "Assign" control sits on the lesson itself and lists your classes. | Khan Academy, CK-12 ("Assign" from the book), Google Classroom (post to several classes at once) | Yes. We have per-class switches on the class page; add the same switches on the lesson and kit pages so a teacher never has to go find the class first. | P0 |
| **Reset or turn off a code.** Resetting never removes students who already joined. | Google Classroom | Yes. We have "new code"; add "pause joining" and say plainly that current students stay. | P1 |
| **A first-run checklist** that disappears when done: activate kit, create class, share code, assign. | Common SaaS pattern; Khan Academy's teacher start guide follows the same order | Yes. This is the "one obvious next step" for a new teacher. | P0 |
| **Roster import** from Google Classroom, Clever or ClassLink. | Khan Academy, Pear Deck, Gizmos (rostered districts skip class codes) | Later. Needs each provider's roster permission and a review by them. | P2 |
| **Live pacing**: pause every student's screen, or move the whole class one screen at a time. | Desmos / Amplify Classroom, Nearpod (live vs. student-paced) | No for now. Our lessons run beside a physical kit on the desk; the teacher paces the room in person. | P2 |

## 2. Students joining with no friction

| Pattern | Where | Adopt? | Priority |
| --- | --- | --- | --- |
| **A dedicated, short join address** that asks for one thing: the code. | Nearpod (join.nearpod.com), Pear Deck (joinpd.com), Khan Academy (/join), Blooket | Yes. Keep `/join`, make the code box the only thing on it, and accept `/join/ABCDEF`. | P0 |
| **Confirm the class before joining.** After the code, show the class and teacher name. | Gizmos ("check that the class shown is correct") | Yes. Stops a mistyped code from landing a student in someone else's class. | P0 |
| **No account needed to take part.** A code is enough. | Nearpod, Pear Deck (no Pear Deck account), Blooket, Desmos | Yes, keep it. This is already our strongest point. | P0 |
| **Students give a name when they join**, so results are readable. | Nearpod, Desmos, Pear Deck (shows names beside responses) | Yes, with limits. See section 7. | P0 |
| **Anonymize switch**: the teacher can hide names when projecting results. | Desmos / Amplify Classroom | Yes. It also lets us keep today's nickname-only mode for schools that want it. | P1 |
| **Sign in with the school account** as a second way in, so work follows the student across devices. | Desmos ("Sign in with Google"), Pear Deck, Gizmos (SSO districts) | Yes for Google, as an option beside the code. | P1 |
| **QR scan for young students.** | Seesaw (built for PreK–3 and shared devices), Blooket | Yes as part of the share panel. Our students are grade 4 and up, so typing a 6-letter code stays the main path. | P0 |
| **Codes that expire** after days or weeks. | Nearpod (14 days by default), Pear Deck (one week) | No. A class with a kit runs for weeks; an expiring code would lock students out mid-unit. | No |
| **Unambiguous code characters.** | Ours already (no O/0 or I/1) | Keep. | — |

## 3. The lesson and lab library

| Pattern | Where | Adopt? | Priority |
| --- | --- | --- | --- |
| **Filters across the top or side, results update at once**: subject, grade, type. | PhET (subject, grade level, type), CK-12 (subject, state, grade) | Yes, with our own filters: kit, type (lesson, lab, video, handout, training), NGSS standard, time. | P0 |
| **Standards are a filter and a visible tag**, not buried in a document. | PhET (NGSS-aligned activities), CK-12 (standards-aligned finder), Amplify Science | Yes. Every card shows its NGSS code; clicking it filters. | P0 |
| **Each card answers four questions**: what is it, how long, which kit, can I open it. | PhET, Gizmos, Khan Academy | Yes. One card component used everywhere, including the student pages. | P0 |
| **Organized by unit first, search second.** | Amplify Science (unit → lesson), Khan Academy (course → unit) | Yes. Kits are our units. The library opens grouped by kit; search and filters cut across. | P0 |
| **A "lesson brief" at the top of every lesson**: what you need, how long, what students do, links to every resource. | Amplify Science ("Lesson Brief" with numbered activity tabs) | Yes. Our lesson page has the parts but no summary; add a brief with time, kit parts needed and standards. | P0 |
| **Teacher resources attached to the item.** | PhET (teaching resources per simulation) | Yes, already the case. Keep manuals and training on the lesson. | — |
| **Locked items stay visible** with a clear reason and one way to unlock. | Gizmos, Labster, Khan (for districts) | Yes. Show "Activate this kit" on locked items; don't hide them. | P0 |
| **A huge catalog with many facets.** | Labster (300+), PhET, Gizmos | No. We have three kits. A heavy faceted search would be mostly empty. Keep four filters. | No |

## 4. Teacher dashboards

| Pattern | Where | Adopt? | Priority |
| --- | --- | --- | --- |
| **Classes first.** The home screen is a set of class cards. | Google Classroom, Khan Academy | Yes. Today the dashboard leads with kits and puts classes in a side column. Swap them. | P0 |
| **Each class card shows what needs attention**: students joined, what's assigned, new results. | Google Classroom (upcoming work on the card), Khan Academy | Yes. | P0 |
| **A student-by-activity grid**: one row per student, one column per assigned item, a status in each cell. | Khan Academy (Assignments and All Progress reports), Nearpod (student reports), Labster (completion %, score, time) | Yes. This is the "readable results view". Statuses: not started, opened, done. Lab numbers open from the cell. | P0 |
| **Two report levels**: a class summary and a per-student view. | Nearpod (summary, activity, student reports), Labster (pick a student) | Yes: the grid, and a page per student. | P1 |
| **A heat map that points at who needs help.** | CK-12 (Teacher Assistant heat maps) | Partly. Color the grid by status; no scoring model. We don't grade. | P1 |
| **Download results.** | Nearpod, Labster | Yes, as CSV. | P1 |
| **Grade sync to the LMS.** | Labster, Pear Deck add-on | Later. | P2 |
| **Charts and statistics widgets.** | Many dashboards | No. Nothing on the dashboard that doesn't lead to a decision. | No |

## 5. The student home

| Pattern | Where | Adopt? | Priority |
| --- | --- | --- | --- |
| **"What do I have to do" is the first screen**, sorted into to do and done. | Google Classroom (To-do page: Assigned, Missing, Done) | Yes: "To do" and "Done". No "Missing"; we have no due dates. | P0 |
| **One big "continue" card** for the next thing. | Khan Academy, Brilliant, Duolingo | Yes. The first unfinished assigned item is the largest thing on the page. | P0 |
| **Progress you can see**: a bar or count per unit. | Khan Academy (mastery), Brilliant, Duolingo (path) | Yes: "3 of 5 done" per kit, and a tick on each finished card. | P0 |
| **A quiet work view**: the lesson or lab fills the screen, navigation shrinks to a back link. | Brilliant, Duolingo (lesson mode), Desmos student view | Yes. Lab, video and lesson pages drop the site navigation down to "Back to my class" and a progress marker. | P0 |
| **A clear finish**: a short "done" moment and the next item. | Brilliant, Duolingo | Yes, kept calm: a tick, "Nice work", and "Next". | P1 |
| **Streaks, points, leaderboards, reminders.** | Duolingo | No. They exist to bring users back daily. Our use is teacher-led and in class, and engagement nudges aimed at children are the kind of design regulators now look at closely. | No |

## 6. Visual design

| Pattern | Where | Adopt? | Priority |
| --- | --- | --- | --- |
| **One primary button per screen**, in the brand color; everything else quieter. | Khan Academy, Brilliant, Google Classroom | Yes. Several of our pages show two or three equal buttons. | P0 |
| **Large, friendly type and generous spacing.** | Brilliant, Duolingo, Khan Academy | Yes. Keep Gabarito and Lexend from the current system. | P0 |
| **Buttons that look pressable.** | Duolingo, Brilliant | Keep. The current "ledge" style already does this. | — |
| **Empty states that say what to do next**, with one button. | Google Classroom, Khan Academy | Yes. We have some; make it a shared component used on every list. | P0 |
| **Skeleton loading states** shaped like the content. | Google Classroom, Khan Academy | Yes. One skeleton component; today only one loading screen exists. | P1 |
| **Color used for meaning, not decoration**: one brand color, status colors only for status. | Google Classroom, Khan Academy | Keep. Already a rule in `design/ui-system.md`. | — |
| **Product shown for real** on the landing page, not illustrated. | Desmos, Brilliant, Khan Academy | Yes. The landing "blueprint" uses the real class code, lesson card, lab and results components. | P0 |
| **Mascots and characters.** | Duolingo, Khan (Khanmigo) | No. Not part of the CurioCrate brand, and Curie.AI is a tool, not a character. | No |

## 7. Student names and email: what keeps us COPPA and FERPA safe

You said we may collect student names and emails. The research says that is normal (Nearpod, Desmos, Pear Deck and
Gizmos all show student names to the teacher), and it is allowed, but only inside these limits.

**What the FTC says** (COPPA FAQ, section N, "COPPA and Schools"):

- A school can consent for parents: "the schools may act as the parent's agent and can consent under COPPA".
- That consent is "limited to the educational context". We may not use the data for any commercial purpose.
- We must give the school notice of what we collect and how we use it, and let the school review a child's
  information, have it deleted, and stop further collection.
- The FTC recommends the school or district, not an individual teacher, decides whether a service is appropriate.

**What changed in 2025–26.** The FTC's amended COPPA rule took effect 23 June 2025, with compliance due 22 April
2026. Secondary sources agree it requires a written, published data-retention policy and separate consent before
disclosing children's data to third parties, and that it left the school-consent guidance above unchanged. I read
this from law-firm and compliance summaries, not the Federal Register text, so a lawyer should confirm it.

**What this means for the design:**

1. Children under 13 give a name only inside a teacher's class, joined with the teacher's code. Never on a public
   sign-up form. The under-13 block on self-made student accounts stays.
2. Collect the least that makes results readable: first name and last initial. No surname, no birthday, no photo.
3. No email is asked of class-code students. Email comes only from a 13+ student account or a school Google sign-in.
4. Student names never go to Curie.AI's provider. The existing filter that strips personal details stays.
5. A teacher can delete any student, and deleting a class deletes its students. Both already work.
6. The Privacy Policy and Terms must change first. They currently promise that class-code students are "never asked
   for a name". Publishing the feature before the policy would make the policy false.
7. FERPA: names plus results are education records. We hold them as a "school official" under the school's control,
   which the policy already states.

## 8. What we will not copy

- Daily-habit mechanics (streaks, XP, leaderboards, push reminders).
- Live teacher control of student screens.
- A large faceted catalog.
- Expiring join codes.
- Fabricated proof: no invented testimonials, school counts or outcome numbers on the landing page.

## Sources

- [Google Classroom: Invite students to your class](https://support.google.com/edu/classroom/answer/6020282?hl=en)
- [Google Classroom: Join a class with a class code](https://support.google.com/edu/classroom/answer/15605102)
- [Alice Keeler: Students find missing work in Google Classroom](https://alicekeeler.com/2021/03/22/students-find-missing-work-in-google-classroom/) (To-do page tabs)
- [ExploreLearning Gizmos: Giving students access using class codes](https://help.explorelearning.com/en/articles/8981669-giving-students-access-to-gizmos-using-class-codes)
- [ExploreLearning Gizmos: Enrolling in a class with a class code](https://legacyhelp.explorelearning.com/en/articles/8981713-enrolling-in-a-class-with-a-class-code)
- [Amplify Classroom (formerly Desmos Classroom): FAQ](https://my.amplify.com/help/en/articles/6773044-faq-desmos-classroom-activities)
- [Amplify: Classroom conversations (pause, pacing, anonymize)](https://my.amplify.com/help/en/articles/6763511-classroom-conversations)
- [Amplify Science 6–8 program features](https://my.amplify.com/help/en/articles/6361853-amplify-science-6-8-program-features)
- [Nearpod: Student, launching a lesson](https://nearpod.zendesk.com/hc/en-us/articles/4405246095764-Student-Launching-a-Nearpod-lesson)
- [Nearpod blog: lesson reports for teachers](https://nearpod.com/blog/?p=36965)
- [Pear Deck: How students join a session](https://help.peardeck.com/how-students-join-a-pear-deck-session)
- [Pear Deck: Google Classroom integration](https://help.peardeck.com/en/migrated/google-classroom-integration)
- [Khan Academy: How do I get started as a teacher?](https://support.khanacademy.org/hc/en-us/articles/202487470-How-do-I-get-started-on-Khan-Academy-)
- [Khan Academy: reporting options for teachers](https://support.khanacademy.org/hc/en-us/articles/360031129891-How-do-I-view-my-students-performance-and-progress)
- [CK-12: How to create a class](https://help.ck12.org/hc/en-us/articles/200352475-How-to-Create-a-Class)
- [CK-12: Creating FlexBook 2.0 assignments](https://help.ck12.org/hc/en-us/articles/360008241794-Creating-FlexBook-2-0-Assignments)
- [Labster: Instructor dashboard for LMS](https://help.labster.com/en/articles/8032662-instructor-labster-dashboard-for-lms)
- [Labster: Dashboard and student results](https://help.labster.com/en/articles/1388246-labster-dashboard-and-student-results)
- [PhET: search results for NGSS](https://phet.colorado.edu/en/search?q=NGSS)
- [Seesaw: Understanding login codes](https://help.seesaw.me/hc/en-us/articles/4424230271501-Seesaw-Codes)
- [Blooket: How to join a game](https://help.blooket.com/hc/en-us/articles/15985153979415)
- [UX Planet: UX and gamification in Duolingo](https://uxplanet.org/ux-and-gamification-in-duolingo-40d55ee09359) (third-party analysis)
- [UX Collective: Reframing streaks on Duolingo](https://uxdesign.cc/3-reframing-streaks-on-duolingo-5-ideas-for-a-more-healthy-and-flexible-approach-to-language-8fd89545771e) (third-party analysis)
- [FTC: Complying with COPPA, Frequently Asked Questions](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions) (section N)
- [Promise Legal: COPPA April 2026 amendments for EdTech](https://blog.promise.legal/coppa-april-2026-amendments-edtech/) (secondary source)

Brilliant was reviewed from its public marketing pages only; I found no documentation of its logged-in screens, so
the Brilliant rows rest on what is publicly visible and on general knowledge of the product.
