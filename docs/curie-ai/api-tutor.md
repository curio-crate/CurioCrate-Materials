# Curie.AI Student Tutor: API for the UI

The Tutor coaches a learner through the lesson they have open: guiding questions, never the answers. Code:
`src/lib/curie-ai/tutor.ts` (pipeline, settings, transcripts) and `src/lib/curie-ai/tutor-safety.ts` (the safety rules).
It is new code beside the old student Curie (`POST /api/curie`, `CurieChat`), which is unchanged (DECISIONS D9).

All responses are JSON with `Cache-Control: no-store`. Errors are `{ error, message }`: show `message` as is (it is
written for the person who sees it). State-changing calls must be same-origin.

## Learner: send a message

`POST /api/curie/tutor/message`

```json
{ "lesson": "luminol-a1-why-it-glows", "message": "why does it glow?", "step": 2 }
```

- `lesson`: the content slug of the lesson open on screen. It must be assigned to the learner's class.
- `step` (optional): the 1-based number of the lab step the learner is on (from the lesson's steps block).
- `message`: up to 500 characters (longer is cut).

200:

```json
{ "ok": true, "reply": "What do you notice about Beaker C?", "flagged": null, "remaining": 28 }
```

- `flagged` is `null`, or why the message was refused or redirected: `self_harm`, `hazard`, `personal_info`,
  `inappropriate`, `answer_fishing`, `off_topic`. The `reply` is already the right thing to show; the UI doesn't need
  to do anything else. For `self_harm` the reply tells the learner to talk to a trusted adult (and 988 in the U.S.)
  and the teacher sees the conversation at the top of their transcripts.
- `remaining`: messages this learner has left today.

Who may call it: only a learner who joined a class with its class code. Errors:

| Status | `error` | When | Suggested UI |
| --- | --- | --- | --- |
| 403 | `forbidden` | a teacher, admin, staff or signed-out visitor | hide the Tutor |
| 403 | `join_class` | a 13+ student account with no class | "Join your class with its class code to use Curie." |
| 403 | `class_off` | the teacher hasn't turned Curie on (or just turned it off) | hide the chat box, show the message |
| 403 | `dpa` | pilot school without a signed data agreement | hide the Tutor |
| 403 | `org_off` | the school or district turned AI off | hide the Tutor |
| 403 | `locked` | a quiz or test is open (assessment lock) | "Curie is closed while your quiz is open." |
| 400 | `lesson` | lesson not assigned to the class | hide the Tutor on that page |
| 400 | `empty` | empty message | keep the send button disabled when empty |
| 429 | `slow_down` | more than 8 messages a minute | ask to wait a minute |
| 429 | `limit` | this learner's daily limit | show the message, disable input until tomorrow |
| 429 | `class_limit` | the class's daily limit (shared with the old Curie) | same |
| 429 | `quota` | the school's monthly AI cap | same |
| 503 | `off` | Curie.AI's Tutor is switched off by Curiocrate | hide the Tutor |

The Tutor always answers: when no model is configured it gives short hints built from the lesson text.

## Teacher: class settings

`GET /api/curie/tutor/settings?classId=<id>` and `PATCH /api/curie/tutor/settings`

```json
{ "classId": "…", "enabled": true, "helpLevel": "hints", "assessmentLock": false, "assessmentLockUntil": "2027-02-08T15:00:00Z", "dailyLimitEach": 30 }
```

Send only the fields that change (plus `classId`). Response: `{ "ok": true, "settings": { …all fields… } }`.

| Field | Values | Notes |
| --- | --- | --- |
| `enabled` | true / false | Off by default. This is the class's existing "Curie on" switch, shared with the old student Curie. Turning it off stops the next message at once. |
| `helpLevel` | `hints` (guiding questions only), `concepts` (may explain the idea), `check_work` (may say if the learner's own answer is on the right track, never gives it) | default `hints` |
| `assessmentLock` | true / false | closes the Tutor until switched off |
| `assessmentLockUntil` | ISO date-time or `null` | closes the Tutor until that time (at most 30 days ahead) |
| `dailyLimitEach` | whole number 1-200 | messages per learner per day (default 30) |

Errors: 404 `not_found` (not the teacher's class), 400 `invalid` with a readable `message`.

## Teacher: preview

`POST /api/curie/tutor/preview` with `{ "classId", "lesson", "message", "step"? }`

Shows exactly what a learner in that class would get (same help level, same safety rules, same model), but nothing is
stored and no learner or class limit is used. Any lesson can be previewed, assigned or not. Response:

```json
{ "ok": true, "reply": "…", "flagged": null, "helpLevel": "hints",
  "students": { "enabled": false, "schoolAllowed": true, "assigned": true, "locked": false } }
```

Use `students` to warn the teacher why learners can't see the Tutor yet ("Curie is off for this class", "This lesson
isn't assigned", "Your school needs to sign the data agreement", "Locked for a quiz").

## Teacher: transcripts

`GET /api/curie/tutor/transcripts?classId=<id>` (the class's own teacher only)

```json
{ "ok": true, "conversations": [
  { "learner": "Bright Comet", "attention": "urgent", "flags": ["self_harm"], "lastAt": "…",
    "messages": [{ "role": "user", "content": "…", "flagged": "self_harm", "lesson": "luminol-a1-why-it-glows", "at": "…" }] }
] }
```

- One conversation per learner, by nickname (or by name where the class uses names).
- Order: `urgent` (distress) first, then `review` (hazard, personal info, inappropriate), then the rest, newest first.
  Make `urgent` hard to miss.
- Personal info a learner typed is never stored: it shows as `[removed: personal information]`; classmates' and the
  teacher's names show as `[name]`.
- Covers both student Curies (they share one table). Kept 30 days, then deleted automatically.

`DELETE /api/curie/tutor/transcripts?classId=<id>` → `{ "ok": true, "deleted": 12 }`. Deletes every Curie conversation
in the class (both Curies). Allowed for the class's teacher or an admin of its school or district; audit-logged. Ask
for confirmation first: it can't be undone.

## Studio: test mode

`POST /api/admin/curie-ai/tutor-test` with `{ "lesson", "message", "step"?, "helpLevel"? }` (Studio accounts with the
`lessons` or `usage` permission). Any lesson, any help level, the same safety rules; nothing goes to transcripts
(calls are still metered). Response: `{ "ok": true, "reply", "flagged", "helpLevel" }`.

## What the model sees (for reviewers)

The lesson's student instructions, the current step, the kit's safety notes, the teacher's notes marked "for your
reasoning only, never quote it", the class's help level, the rules, and the learner's last 6 unflagged messages on this
lesson. The learner is an anonymous id. Names on the class roster, the teacher's name and the school's name are
removed before anything is sent, and again in the gateway.
