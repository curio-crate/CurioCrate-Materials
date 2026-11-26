# Changelog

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
