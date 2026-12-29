# Curie.AI year planner API (Teacher Integrator, mode B)

For the UI designers. Plan: `docs/curie-ai/plan.pdf`, "Mode B: year plan to weekly kits". Code:
`src/lib/curie-ai/yearplan.ts` (flow), `yearplan-extract.ts` (docx/pdf/Google Doc text, heuristic stand-in),
`yearplan-validate.ts` (calendar maths and hard rules, pure), `ics.ts`. Tests: `tests/curie-ai-yearplan.test.ts`.

All responses are JSON with `Cache-Control: no-store` (except the `.ics` file). Errors look like
`{ "error": "<code>", "message": "<plain sentence to show the teacher>" }`.

## The flow

```
POST /year-plan            → status "extracting"  (job: read the plan onto the calendar)
                           → status "extracted"   teacher checks and fixes each week (PATCH week)
POST /year-plan/:id/match  → status "matching"    (job: kits per week, every pick checked by code)
                           → status "ready"       "Your schedule is ready" notice; teacher accepts / swaps / clears / locks
POST /year-plan/:id/regenerate (mid-year, edited plan) → "extracting" → "extracted" → match again
any job failure            → status "failed", `error` holds a short message; the nightly sweep retries
```

Poll `GET /year-plan/:id` (every few seconds while `status` is `extracting` or `matching`), or show the notices from
`GET /year-plan` on the home screen. The model never sees pupil names: the plan is scanned first (roster display names
and nicknames of all the teacher's classes, the teacher's own name, the school and district names), and the response
says how many were removed.

## Who may call

| Endpoint | Teacher | School/district admin | Staff | Student / guest |
| --- | --- | --- | --- | --- |
| `/api/curie/integrator/year-plan/**` | own plans | 403 | GET any plan (support, read-only); can't create or change | 403 |
| `/api/curie/schedules` | 403 (unless also the school's org admin) | own school (a district: its schools) | any school, `?org=<id>` | 403 |

Model-starting calls (upload, match, regenerate) are rate limited (`curieYearPlan`: 5 per 10 minutes per teacher; 429
`{ "error": "slow_down" }`) and go through the gateway checks: `503 off` (planner switched off), `403 org_off`
(school turned AI off), `429 quota`. Review calls (GET, PATCH, seen, calendar) call no model and have no rate limit.
State-changing calls must be same-origin (403 `forbidden` otherwise).

## Week JSON (`WeekView`)

The plan's week shape plus review fields. One object per kit slot: with `kits_per_week` 2 or 3 a week has slots 0..2.

```json
{
  "id": "uuid of this week row (use it in PATCH)",
  "week_start": "2027-02-08",
  "slot": 0,
  "unit": "Kinetics",
  "topics": ["reaction rate", "catalysts"],
  "ngss_pe": ["HS-PS1-5"],
  "teaching_days": 4,
  "kit_id": "CHEM-014",
  "kit": { "name": "Reaction Rates Kit", "safety_level": "Goggles required", "online_lab_url": null, "teacher_guide_url": "https://…" },
  "fit_reason": "Students vary temperature and concentration to measure reaction rate",
  "periods_needed": 2,
  "owned": false,
  "order_by": "2027-01-29",
  "confidence": "high",
  "state": "proposed",
  "flag": null,
  "locked": false,
  "past": false
}
```

- `kit_id` null + `fit_reason`: no kit fits ("No kit fits this week.", sometimes followed by the closest kit's reason,
  e.g. "… CHEM-014 can't arrive in time: it had to be ordered by 2027-01-29."), or "No teaching days this week.",
  or "This week has already passed.".
- `state`: `proposed` (Curie's pick) · `accepted` (on the teacher's calendar) · `cleared` (teacher removed it) ·
  `flagged` (Curie's pick broke a rule and was dropped; `flag` says why in plain words, `kit_id` is null).
- `periods_needed`, `owned`, `order_by` always come from the catalog (`order_by` = week_start − lead_time_days; null
  when owned). `teaching_days` comes from the calendar (the teacher may edit it).
- `locked`: kept as is when the plan is matched again or regenerated. `past`: week_start is before today.

## Endpoints

### `POST /api/curie/integrator/year-plan` — upload

JSON, or `multipart/form-data` when uploading a file (max 5 MB).

| Field | | |
| --- | --- | --- |
| `title` | optional | ≤ 120 chars; default "Year plan 2026" |
| `text` | one of | the pasted plan |
| `file` | one of | `.docx` or `.pdf` (FormData only). Scanned PDFs (no text layer) and old `.doc` are refused with a "paste the text instead" message |
| `gdoc_url` | one of | `https://docs.google.com/document/d/<id>/…` only. The doc must be shared "Anyone with the link"; a private doc gives a clear 400 |
| `calendar` | required | `{ "start_date": "2026-08-17", "end_date": "2027-06-11", "holidays": [{ "start": "2026-11-23", "end": "2026-11-27" }, "2027-01-18"], "testing_weeks": ["2027-05-03"] }` (a JSON string in FormData). Holidays are ranges or single dates; a testing week is any date in that week. ≤ 60 weeks |
| `kits_per_week` | optional | 1 (default), 2 or 3 |
| `allow_repeats` | optional | default false |
| `class_id` | optional | one of the teacher's own classes (used for class size on the order list) |

`202 { "plan_id": "uuid", "status": "extracting", "names_removed": 2, "other_removed": 1 }`
(`names_removed`: roster/teacher/school names; `other_removed`: emails, phone numbers, ID numbers.)
Errors: 400 `source` | `calendar` | `kits_per_week` | `class` | `bad_request`, 413 `too_large`, 403 `teacher_only`.

### `GET /api/curie/integrator/year-plan` — the teacher's plans

`200 { "plans": [PlanSummary], "notices": [{ "plan_id", "title", "message": "Your schedule is ready." }] }`

`PlanSummary`: `{ id, title, status, error, source_kind ("paste"|"docx"|"pdf"|"gdoc"), class_id, calendar: { start_date,
end_date, holidays, testing_weeks }, kits_per_week, allow_repeats, ready_notice (bool), created_at, updated_at }`.

### `GET /api/curie/integrator/year-plan/:id`

`200 { "plan": PlanSummary & { "weeks": [WeekView] } }` (weeks ordered by week, then slot). 404 `not_found` for
someone else's plan.

### `PATCH /api/curie/integrator/year-plan/:id` — settings, accept all

Body (any of): `{ "title", "kits_per_week", "allow_repeats", "class_id", "action": "accept_all" }`.
`accept_all` accepts every `proposed` week whose kit still passes the rules (a week that no longer passes becomes
`flagged`). Changing `kits_per_week` or `allow_repeats` takes effect at the next match.
`200 { "plan": …, "accepted": 12, "flagged": 0 }`. 409 `busy` while extracting or matching.

### `DELETE /api/curie/integrator/year-plan/:id`

Deletes the plan and its weeks. `200 { "ok": true }`.

### `PATCH /api/curie/integrator/year-plan/:id/weeks/:weekId` — fix a week, review a kit

Fix the extraction (before or after matching; applies to every slot of that week):
`{ "unit": "Kinetics", "topics": ["reaction rate"], "ngss_pe": ["HS-PS1-5"], "teaching_days": 4 }`
(topics ≤ 10; `ngss_pe` must be NGSS codes; `teaching_days` 0–7).

Act on the kit (can be combined with the fields above):

| `action` | |
| --- | --- |
| `accept` | puts the week's kit on the calendar (re-checked first) |
| `swap` + `kit_id` | the teacher's own pick; checked with the same rules as Curie's; becomes `accepted`, `fit_reason` "Chosen by you." |
| `clear` | removes the kit (`state` `cleared`) |
| `lock` / `unlock` | keep this week when matching again or regenerating |

`200 { "plan": … }` (the whole plan, so the calendar redraws). A rule break is `422 { "error": "rule", "message":
"CHEM-014 needs CHEM-006 first. Schedule CHEM-006 in an earlier week." }`. Other errors: 400 field codes, 404, 409 `busy`.

The rules (same text in `flag` and 422 messages): not in the catalog · retired · more kits than `kits_per_week` ·
class periods > teaching days · repeated kit (unless `allow_repeats`) · prerequisite not in an earlier week and not
owned · not owned and its `order_by` has passed (weeks still to come only).

### `POST /api/curie/integrator/year-plan/:id/match`

Body: none. `202 { "plan_id", "status": "matching" }`. 409 `busy` if a job is running, 409 `nothing` if the plan has
no weeks. Locked weeks and past weeks are kept; every other week is matched again (teacher's accepts on unlocked
future weeks are replaced, so suggest locking accepted weeks first).

### `POST /api/curie/integrator/year-plan/:id/regenerate` — mid-year

Same fields as the upload, all optional, but send the edited plan (`text`, `file` or `gdoc_url`) and/or a changed
`calendar`. Only weeks from today on are replaced; locked and past weeks stay. The plan goes to `extracted`: show the
weeks for checking, then call match. `202 { "plan_id", "status": "extracting", "names_removed", "other_removed" }`.

### `POST /api/curie/integrator/year-plan/:id/seen`

Marks the "your schedule is ready" notice as seen. `200 { "ok": true }`. Matching again raises it again.

### `GET /api/curie/integrator/year-plan/calendar[?plan=<id>]` — the teacher's Curie calendar

Accepted weeks across all the teacher's plans (or one). `200 { "weeks": [WeekView & { "plan_id", "plan_title" }] }`.

### `GET /api/curie/integrator/year-plan/calendar.ics[?plan=<id>]` — Google Calendar export

`text/calendar` download (`curiocrate-kits.ics`): one all-day event per accepted kit, Monday to Friday of its week,
with unit, periods, owned / order-by date, safety level and the teacher guide link. UIDs are stable, so importing
again updates the same events. In Google Calendar: Settings → Import & export → Import.

### `GET /api/curie/schedules[?org=<id>]` — the school order list (read-only)

School and district admins get their own school (a district gets its schools; `?org=` for another school is 403).
Staff must pass `?org=<id>`. Teachers who aren't their school's admin get 403.

```json
{
  "org": { "id": "uuid", "name": "Hillcrest High", "type": "school" },
  "items": [
    { "week_start": "2026-10-12", "kit_id": "CHEM-014", "kit_name": "Reaction Rates Kit", "school_id": "uuid",
      "teacher_id": "uuid", "teacher_name": "Ada Pemberton", "class_size": 28, "kits_needed": 1, "owned": false,
      "status": "needs_ordering", "order_by": "2026-10-02", "order_overdue": false, "past": false }
  ],
  "totals": [
    { "school_id": "uuid", "kit_id": "CHEM-014", "kit_name": "Reaction Rates Kit", "owned": false, "weeks": 3,
      "kits_needed": 2, "first_order_by": "2026-10-02" }
  ]
}
```

`class_size` is a count of the plan's class (or the teacher's largest class); never names. `kits_needed` =
ceil(class size ÷ (group_size × units_per_kit)), 1 when unknown. `totals.kits_needed` is the most needed in any one
week (kits are reused across weeks). Ownership and order-by dates are recomputed from the catalog at read time.
