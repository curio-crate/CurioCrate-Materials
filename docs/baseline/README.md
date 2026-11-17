# Baseline: the site before the revamp

Captured 16 November 2026 from `main` (commit 0fa1c79), running locally as a production build.

- `axe.json`: accessibility check (WCAG 2.1 A and AA) of 12 pages at phone, Chromebook and desktop widths, in light and
  dark: 72 page states. Result: 2 violations (the provider table on `/privacy` at phone width can't be scrolled by
  keyboard) and no sideways scrolling. The console error recorded in this file on every page was caused by the
  checker itself (it tries to re-download the font stylesheet); the pages have no console errors when loaded normally.
- `lighthouse.json`: Lighthouse scores, default mobile settings, one run each. Single runs vary by a few points.

| Page | Performance | Accessibility | Best practices |
| --- | --- | --- | --- |
| Home | 88 | 100 | 100 |
| Sign in | 95 | 100 | 100 |
| Join | 100 | 100 | 100 |
| Demo | 92 | 100 | 100 |
| Dashboard | 86 | 100 | 100 |
| Class (teacher) | 100 | 100 | 100 |
| Student home | 94 | 100 | 100 |

Reproduce with `node scripts/audit/capture.mjs <url> <dir> legacy` and `node scripts/audit/lighthouse.mjs <url> <dir>`.
Screenshots are written to `shots/` and are not committed.
