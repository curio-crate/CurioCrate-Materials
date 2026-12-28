# Lab Playground

Where people design, simulate, test and publish online chemistry labs, built on the lab engine.

## How it fits together

| Piece | Where |
| --- | --- |
| The lab document (one JSON spec, its schema and the frame messages) | `src/lib/lab-studio/spec.ts` |
| Chemistry simulation and checks (pure TypeScript, no DOM, no server imports) | `src/lib/lab-sim/` |
| The engine (canvas stage, glassware art, particle view, graphs) and the runtime that turns a spec into a lab | `public/lab-engine/` |
| Sandboxed page the lab runs in | `src/app/api/lab-frame/` |
| React wrapper around that page | `src/components/labs/playground/LabFrame.tsx` |
| Accounts, permission, projects, versions, submissions, reviews, publishing | `src/lib/lab-studio/*.ts` |
| Designer pages (Materials) | `src/app/(site)/playground/` |
| Staff pages: permission, certification, review, approval (Studio repo) | `src/app/admin/labs/` |

A lab always runs inside a sandboxed frame with an opaque origin and no network. Designers can write JavaScript (code
mode), so their code must never share an origin with a teacher's or student's session.

## Who can do what

| | Practice | Submit for certification | Submit for publishing | Review and score | Approve, unpublish | Grant permission, certify, revoke |
| --- | --- | --- | --- | --- | --- | --- |
| Teacher account, no permission | | | | | | |
| Permission to design | ✓ | ✓ | | | | |
| Certified designer | ✓ | | ✓ | | | |
| Studio: Heads and Directors of Curriculum | | | | ✓ | | |
| Studio: Product Officer, Head of Production, Admin | | | | ✓ | ✓ | ✓ |

- Certification is per person. Revoking it blocks new publish submissions and approval of waiting ones. Labs already
  live stay live until someone unpublishes them.
- A submission freezes a version. What reviewers score is exactly what goes live.
- Students are never designers. Student accounts can't be given the permission.

## Deploying

Deploy Materials first, with its migration (`drizzle/0024_lab_playground.sql`, new tables only), and Studio after it.
Studio's lesson and content pages read `lab_publications`, so they fail on a database that doesn't have the table yet.

## Honest simulation

An instrument returns a number only when the model can compute it. Otherwise it returns a reason, and the lab shows
"Not modelled" with that reason. No default, placeholder or random value ever stands in for a result.

## Going live

Deploy Materials (it runs migration 0024) before Studio: Studio's lesson and content pages read `lab_publications`.
