# API: Teacher Integrator, lesson mode

`POST /api/curie/integrator/lesson`: up to three Curiocrate kits for one lesson (plan: "Mode A: lesson to kit").

Who: teachers and Curiocrate staff. A student, guest or school admin gets `403 {"error":"forbidden"}`.
Code: `src/lib/curie-ai/integrator-lesson.ts` (`recommendForLesson`), route `src/app/api/curie/integrator/lesson/route.ts`.

## Request

JSON body. Give **exactly one** of `lessonText`, `contentSlug` or `request`.

```json
{
  "lessonText": "Kinetics lab day (HS-PS1-5). Students vary temperature ...",
  "periods": 2,
  "classId": "5b0c1c9e-1f0e-4d43-9a43-1f1d2e3c4b5a"
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `lessonText` | string, ≤ 20,000 chars | A pasted lesson. |
| `contentSlug` | string | A lesson from the teacher's library. Only items the teacher can open (same access rule as the lesson page). |
| `request` | string, ≤ 500 chars | A short ask, e.g. `"something hands-on for reaction rates, 2 days"`. "2 days" / "three periods" sets `periods` when `periods` isn't given. |
| `periods` | integer 1–30, optional | Class periods available. Kits needing more are left out. |
| `classId` | uuid, optional | Must be one of the teacher's own classes (else 404 `class`). |

Unknown fields are rejected (400).

## Response 200

```json
{
  "mode": "live",
  "recommendations": [
    {
      "kit_id": "CHEM-014",
      "name": "Reaction Rates Kit",
      "summary": "Vary temperature and concentration to measure reaction rate.",
      "ngss_pe": "HS-PS1-5",
      "topic": "reaction rate",
      "reason": "Students vary temperature and concentration and time the reaction.",
      "placement": "main_lab",
      "periods_needed": 2,
      "owned": false,
      "safety_level": "Goggles required",
      "safety_notes": "Goggles and gloves for every step.",
      "online_lab_url": null,
      "teacher_guide_url": "https://materials.curiocrate.org/guides/rates",
      "lead_time_days": 10
    }
  ],
  "none_fit_reason": null,
  "closest_online_lab": null,
  "standards_found": ["HS-PS1-5"],
  "periods": 2,
  "details_removed": 4,
  "notice": null
}
```

| Field | Notes |
| --- | --- |
| `mode` | `"live"` (Gemini picked, code checked) or `"local"` (a plain catalog search: no model key, or the model was unreachable). Label it in the UI. |
| `recommendations` | 0–3 cards, best first. Every `kit_id` is an active catalog kit (invented and retired kits are dropped by the server). |
| `placement` | `"hook"`, `"main_lab"` or `"extension"`. The local search always says `"main_lab"`. |
| `reason`, `topic` | The model's one line (≤ 200 chars) and topic. Everything else on a card comes from the catalog row, never from the model. |
| `owned` | The school already has this kit (an active kit entitlement). `false` = needs ordering; `lead_time_days` says how far ahead. |
| `ngss_pe` | The standard the kit matches: always one of the kit's own standards, or `null`. |
| `none_fit_reason` | Set only when `recommendations` is empty: say "No kit fits" honestly; don't show a weak match. |
| `closest_online_lab` | Only when nothing fits: `{ "kit_id", "name", "online_lab_url" }` of the closest active kit with an online lab, or `null`. |
| `standards_found` | NGSS codes found in the lesson (or on the library item). |
| `periods` | The period limit used (from the body or the request text), or `null`. |
| `details_removed` | How many names, emails, phone numbers and ids were removed before anything was sent to a model (e.g. "4 personal details were removed before sending"). |
| `notice` | A short sentence to show when set (e.g. "Curie.AI couldn't answer just now, so these come from a catalog search."). |

No kit fits:

```json
{
  "mode": "local",
  "recommendations": [],
  "none_fit_reason": "The kits that match this lesson need more than 1 class period.",
  "closest_online_lab": { "kit_id": "BIO-003", "name": "Leaf Disk Kit", "online_lab_url": "https://materials.curiocrate.org/labs/leaf-disks" },
  "standards_found": [],
  "periods": 1,
  "details_removed": 0,
  "notice": null
}
```

## Errors

| Status | `error` | When |
| --- | --- | --- |
| 400 | `invalid` | Body isn't valid (none or several inputs, too long, unknown field). Has a `message`. |
| 400 | `input` / `too_long` | Same checks inside the library code. |
| 403 | `forbidden` | Not a teacher or staff, or a cross-site request. |
| 403 | `no_access` | The library item needs a kit or plan the teacher doesn't have. |
| 403 | `org_off` | The school or district turned Curie.AI off. |
| 404 | `not_found` | No such library item. |
| 404 | `class` | `classId` isn't one of the teacher's classes. |
| 429 | `slow_down` | Burst limit (15 a minute). |
| 429 | `quota` | Daily teacher cap or the school's monthly cap. Has a `message`. |
| 503 | `off` | The lookup role is switched off in Studio. Has a `message`. |

Gateway errors (`forbidden`, `off`, `org_off`, `quota`, `provider`) carry a ready-to-show `message`.

## Privacy

Before anything goes to Gemini, the lesson is scrubbed of the teacher's name, every display name and nickname on
the teacher's class rosters, the school's and district's names, emails, phone numbers, addresses and long ids; the
gateway scrubs again. No roster counts are sent. The API key never leaves the server.
