# Curie.AI: catalog admin, kill switches, org settings (area A)

For the UI designers. All responses are JSON with `Cache-Control: no-store`. Every state-changing call must be
same-origin (else `403 { error: "forbidden" }`). Errors look like `{ error, message?, field? }`; `field` names the
input that failed validation.

## Studio (studio.curiocrate.org, a Studio session cookie)

Permissions come from `src/lib/auth/roles.ts`: **kits** = Admin, Head of Production, Product Officer;
**security** = Admin only. Without the permission: `403 { error: "forbidden" }`.

### Kit catalog (permission `kits`)

`CatalogRow` = `{ kitId, kitRef, name, summary, subject, course, ngssPe[], topics[], keywords[], classPeriods,
groupSize|null, unitsPerKit|null, prerequisites[], safetyLevel, safetyNotes, onlineLabUrl|null,
teacherGuideUrl|null, leadTimeDays, status, updatedBy, createdAt, updatedAt }`.

`status`: `active` (Curie.AI may recommend it), `draft` (not yet; seeded in-development kits), `retired` (never
recommended). Rows are never deleted.

| Call | Body | Response |
| --- | --- | --- |
| `GET /api/admin/curie-ai/catalog?status=active\|draft\|retired` | | `200 { kits: CatalogRow[] }` (active, then draft, then retired) |
| `POST /api/admin/curie-ai/catalog` | `CatalogInput` | `201 { kit }` · `400 { error: "invalid", message, field }` |
| `GET /api/admin/curie-ai/catalog/{kitId}` | | `200 { kit }` · `404` |
| `PATCH /api/admin/curie-ai/catalog/{kitId}` | any subset of `CatalogInput` (not `kitId`) | `200 { kit }` · `400` · `404` |
| `POST /api/admin/curie-ai/catalog/{kitId}/retire` | | `200 { kit }` (status `retired`) · `404` |

`CatalogInput` rules:

- `kitId`: `^[A-Z]{2,5}-\d{3}$` after upper-casing (`chem-014` → `CHEM-014`). Fixed once created.
- `name`, `subject`: required. `summary` ≤ 1000, `safetyNotes` ≤ 2000 characters.
- `ngssPe`, `topics`, `keywords`, `prerequisites`: an array, or one comma/newline-separated string. `ngssPe` must be
  NGSS performance expectations (`HS-PS1-5`, `4-PS3-2`, `K-2-ETS1-1`).
- `prerequisites`: kit_ids already in the catalog (any status), never the kit itself.
- `classPeriods`, `leadTimeDays`: required whole numbers ≥ 0. `groupSize`, `unitsPerKit`: whole numbers ≥ 0 or
  empty/null (unknown).
- `onlineLabUrl`, `teacherGuideUrl`: `https://` only, or empty.
- `kitRef`: id of a platform kit (`kits.id`), or empty. It powers "your school already owns this".

Every create, update and retire writes an `audit_log` row (`curie_catalog.create|update|retire`, target
`curie_kit`).

### Kill switches (permission `security`)

| Call | Body | Response |
| --- | --- | --- |
| `GET /api/admin/curie-ai/switches` | | `200 { switches: [{ role, enabled, reason, updatedBy, updatedAt }] }` (one per role; no row = on) |
| `POST /api/admin/curie-ai/switches` | `{ role: "lookup"\|"planner"\|"tutor"\|"questions", enabled: boolean, reason?: string }` | `200 { switch }` · `400` |

Switching off needs a `reason` (3+ characters). Takes effect on the next request for everyone. Audit:
`curie_ai.switch_off|switch_on`, target `curie_ai_role`.

### Status and usage (permission `security`)

`GET /api/admin/curie-ai/status` → `200 { roles, usage, since }`

- `roles`: `[{ role, label, provider, keyVar, keySet, model, mode: "live"|"local"|"off", detail }]`. `keySet` is a
  boolean: no key, or any part of one, is ever returned. `detail` says why a role isn't live (missing key, compliance
  gate, `CURIE_ROLES_DISABLED`). The Studio switch is separate: combine with `/switches`.
- `usage`: calls in the last 30 days, `[{ role, accountType, orgId, mode, calls, failed, inputTokens, outputTokens }]`.

### Studio pages (plain, for reference)

`/admin/curie-ai` (role status, kill switches, usage; Admins), `/admin/curie-ai/catalog` (list + add),
`/admin/curie-ai/catalog/{kitId}` (edit + retire). Sidebar: "Curie.AI" under Curriculum (permission `kits`).

## Teacher side (materials.curiocrate.org, a teacher session)

### School or district AI switch

| Call | Body | Response |
| --- | --- | --- |
| `GET /api/curie/org-settings` | | `200 OrgAiState` · `403` (student, guest, Studio) · `404 { error: "no_org" }` |
| `POST /api/curie/org-settings` | `{ enabled: boolean }` | `200 OrgAiState` · `400` · `403 { error: "not_admin" \| "forbidden" }` · `404` |

`OrgAiState` = `{ orgId, orgName, scope: "school"|"district", aiEnabled, districtOff, effective, canChange, updatedAt }`.

- Any teacher in the organisation may read it (to explain why Curie.AI is off); only its admin (`canChange`, a
  teacher with `is_org_admin`) may change it, and only for their own school or district.
- A district's switch covers all its schools: `effective = aiEnabled && !districtOff`. A school can't switch AI back
  on under a district that has it off.
- When off, every Curie.AI call from that school returns `403 { error: "org_off" }`.
- Audit: `curie_ai.org_off|org_on`, target `organization`.
