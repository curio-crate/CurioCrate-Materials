# Curie.AI home screen questions: API for UI designers

The home screen shows short questions from a cache. An NVIDIA model fills the cache in nightly batches; staff
approve them in Studio; page loads only read the cache and never call a model. Library: `src/lib/curie-ai/questions.ts`
(the batch job and serving), `src/lib/curie-ai/question-check.ts` (the answer-key checks).

## GET /api/curie/questions

Any account, including signed-out guests. Optional `?unit=<course>|<ngss_pe>` (teachers and staff only; ignored
for others), e.g. `?unit=HS%20Chemistry%7CHS-PS1-5`.

```json
{
  "audience": "student",               // student | teacher | admin | guest | staff
  "units": ["HS Chemistry|HS-PS1-5"],  // the units picked for, current first (may be empty)
  "source": "unit",                    // unit | general | sample | staff | off
  "off": "org",                        // only when nothing AI-made may be shown: "org" (school/district turned AI off) or "role" (switched off in Studio)
  "questions": [
    {
      "id": "uuid or sample-3",
      "type": "multiple_choice",       // multiple_choice | short_answer | discussion
      "question": "Which of these topics is part of the Reaction Rates Kit?",
      "choices": ["Catalysts", "Food webs", "Cell division", "Plate tectonics"],  // null unless multiple_choice
      "ngss_pe": "HS-PS1-5",
      "course": "HS Chemistry",
      "unit_key": "HS Chemistry|HS-PS1-5",  // null for the fixed sample set
      "kit_id": "CHEM-014",            // null when no catalog kit; always an active catalog kit
      "kit_name": "Reaction Rates Kit",
      "sample": false,                 // true = from the fixed, hand-written set

      // teacher and staff only:
      "answer_key": "Catalysts",
      "explanation": "One or two sentences.",
      "use": "warm_up",                // teacher: warm_up | exit_ticket | discussion (the "Warm-up:" prefix is removed from the text)

      // staff only:
      "check_status": "passed",        // passed | failed
      "review_state": "approved",      // pending | approved | rejected
      "batch_id": "uuid"
    }
  ]
}
```

What each account type gets:

| Account | Questions | Keys |
| --- | --- | --- |
| Guest | The fixed public sample set (8 items), `Cache-Control: public, max-age=3600` | No |
| Student | 3 to 5 approved student questions for their current unit (from their class's assigned lessons), topped up from other units, then the fixed set. The same set all day; it changes daily. | **Never** (use the check endpoint) |
| Teacher | Up to 6 approved warm-ups, exit tickets and discussion prompts for their classes' units (or `?unit=`) | Yes, with `kit_id` for one click into the Integrator |
| School/district admin | A sample of approved student questions, as students see them | No |
| Staff | Every question of `?unit=` (200) or the latest 50, any state, with check status | Yes |

Empty states: `questions: []` with `off` set means AI is turned off for this school or role: show nothing (or a
quiet note), not an error. A 403 `{ error: "forbidden" }` can't happen for this endpoint today (every account type
may read).

## POST /api/curie/questions/check

Same origin only. Body `{ "id": "<question id>", "answer": "<the choice text, a letter, or typed text>" }`.

```json
{ "correct": true, "explanation": "Electrons carry a negative charge..." }
{ "correct": false, "explanation": "...", "hint": "units" }   // right number, units missing
{ "correct": null, "explanation": "..." }                    // discussion: no right answer
```

Multiple choice compares the exact choice (or its letter A to E). Short answers are compared case-, space- and
punctuation-insensitively, and numbers within 1% with matching units ("298.2 kelvin" = "298.2 K"). The key itself is
never returned. 404 `not_found` when the id isn't a question this account can see (guests can check only the sample
set; students only approved student questions). 400 `id` when the id is missing.

## Studio: /api/admin/curie-ai/questions/**

Studio session with the `lessons` permission (curriculum roles and admins); others get 403.

| Method and path | What |
| --- | --- |
| `GET /api/admin/curie-ai/questions?unit=&state=&audience=` | `{ batches, units }`. `state` is a review state (`pending`, `approved`, `rejected`) or a run status (`queued`, `running`, `done`, `failed`). `units`: every active unit `{ key, course, ngss_pe, kit_ids }`. |
| `POST /api/admin/curie-ai/questions` `{ unit, audience }` | Queue a draft batch for one unit (`audience`: `student` or `teacher`). 202 `{ batch }`; the next `/api/cron/curie` sweep runs it. 404 `unknown_unit`. |
| `GET /api/admin/curie-ai/questions/batches/<id>` | `{ batch, questions }`: every question of the batch, failed ones included, each with `reasons` (why it failed). |
| `POST /api/admin/curie-ai/questions/batches/<id>` `{ action: "approve" \| "reject" }` | Approve: the batch's passed questions go live (ones rejected singly stay rejected). Reject: none of them show. 409 `not_ready` if the batch hasn't finished. Audit-logged. |
| `POST /api/admin/curie-ai/questions/items/<id>` `{ action: "approve" \| "reject" }` | One question. 409 `failed_check` when approving a question that failed its checks. Audit-logged. |

A batch: `{ id, unitKey, audience, status, requested, kept, dropped, model, reviewState, reviewedBy, reviewedAt, createdAt }`.
`model` is `local` for the deterministic stand-in (no key set).

## How a batch is made (for the review screen's wording)

1. Nightly, one batch per active unit (course + standard, from the kit catalog) and audience, at most 50 a night.
   A unit with a batch still running or waiting for review gets no new one until it is reviewed (or 14 days pass).
2. The model gets only the course, the standard, the audience and the catalog's kit names, topics and summaries.
3. Every question is checked: format and lengths; a multiple-choice key is exactly one of distinct choices; numeric
   answers have units and sensible significant figures; every chemical equation is balanced (and a "balance this"
   key really balances it); `kit_id` is a real active kit (otherwise cleared); student questions contain nothing
   unsafe (no at-home chemistry, mixing, tasting, fire...). When the model is live, a second call solves each question
   on its own and must agree with the key.
4. Failed questions are kept (`check_status: "failed"`) so staff can see what was dropped; they are never served.
