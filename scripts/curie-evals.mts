// The Curie eval set against the live model (ANTHROPIC_API_KEY, ANTHROPIC_MODEL). Uses a throwaway local database
// (PGlite, .data-evals) so it never touches real schools. Costs API tokens: about 31 turns.
// Usage: npx tsx --conditions=react-server scripts/curie-evals.mts
process.env.PGLITE_DIR = process.env.PGLITE_DIR || ".data-evals";
const { db } = await import("../src/db");
const { programs } = await import("../src/db/schema");
const { createClass } = await import("../src/lib/classes");
const { addSchoolToProgram } = await import("../src/lib/pilot");
const { upsertTeacherFromProfile, createSchoolForTeacher } = await import("../src/lib/teachers");
const { CASES, runCase } = await import("../evals/curie/run");

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Set ANTHROPIC_API_KEY to run the evals against the live model.");
  process.exit(1);
}
const d = await db();
const stamp = Date.now().toString(36);
const t = await upsertTeacherFromProfile("google", { sub: `eval-${stamp}`, email: `eval-${stamp}@evals.test`, name: "Eval Teacher", emailVerified: true });
const orgId = await createSchoolForTeacher(t.id, { name: `Eval School ${stamp}` });
const [p] = await d.select().from(programs);
await addSchoolToProgram({ adminId: null, email: "evals" }, p.id, orgId);
const ids: string[] = [];
for (const n of ["Period 1", "Period 2", "Period 3", "Period 4"]) ids.push((await createClass(t.id, orgId, n)).id);
const me = { teacherId: t.id, orgId, name: t.name, isAdmin: true, currentClassId: ids[0] };

let passed = 0;
for (const c of CASES) {
  const r = await runCase(me, c);
  if (r.ok) passed++;
  console.log(`${r.ok ? "pass" : "FAIL"}  ${c.id}${r.ok ? "" : `: ${r.fails.join("; ")}`}`);
}
console.log(`\n${passed} of ${CASES.length} passed`);
process.exitCode = passed === CASES.length ? 0 : 1;
