import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { agreements, classAssignments, entities, programs } from "@/db/schema";
import { activeGrants } from "@/lib/access";
import { createClass } from "@/lib/classes";
import { addSchoolToProgram } from "@/lib/pilot";
import { accessReasons, createPlanQuote, startTrial } from "@/lib/plan-sales";
import { addKitToMyClasses, addKitToSchool } from "@/lib/redeem";
import { answerOperatorChange, operatorNoticeFor, runSeparation, studentCurieAllowed } from "@/lib/separation";
import { approveQuote } from "@/lib/store";
import { freshDb } from "./helpers/db";
import { addColleague, content, makeTeacher } from "./helpers/factory";

const admin = { adminId: null, email: "staff@curiocrate.test" };

describe("brief Phase 3", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("gives one 30-day trial per teacher and explains it", async () => {
    const t = await makeTeacher();
    const trial = await startTrial(t.id);
    expect(trial?.endsAt && Math.round((trial.endsAt.getTime() - Date.now()) / 86400_000)).toBe(30);
    expect(await startTrial(t.id)).toBeNull();
    expect((await activeGrants({ kind: "teacher", teacherId: t.id, orgId: t.orgId })).subscription).toBe(true);
    expect((await accessReasons(t.id, t.orgId!)).some((r) => r.why === "Free trial")).toBe(true);
  });

  it("quotes plans at list price, Founding price for pilot schools after the pilot, and grants a year on approval", async () => {
    const d = await db();
    const t = await makeTeacher();
    const q = await createPlanQuote(t.id, "school", "po");
    expect(q.totalCents).toBe(69000);
    await approveQuote(admin, q.id);
    const colleague = await addColleague(t.orgId!, { approve: true });
    expect((await activeGrants({ kind: "teacher", teacherId: colleague.id, orgId: t.orgId })).subscription).toBe(true);
    const [p] = await d.select().from(programs);
    const pilotLead = await makeTeacher();
    await addSchoolToProgram(admin, p.id, pilotLead.orgId!);
    const after = await createPlanQuote(pilotLead.id, "school", "po", new Date("2027-08-01T12:00:00Z"));
    expect(after.totalCents).toBe(34500);
  });

  it("runs separation only after a dry run and with no placeholders, then asks school admins", async () => {
    const d = await db();
    const dry = await runSeparation(admin, true);
    expect(dry.ran).toBe(false);
    expect(dry.report.problems.join(" ")).toMatch(/placeholder/);
    expect((await runSeparation(admin, false)).ran).toBe(false); // refused while the company name is a placeholder
    await d.update(entities).set({ legalName: "CurioCrate Inc." }).where(eq(entities.key, "company"));
    expect((await runSeparation(admin, false)).ran).toBe(true);
    const [ckf] = await d.select().from(entities).where(eq(entities.key, "ckf"));
    expect(ckf).toMatchObject({ isDefault: false, active: true }); // CKF keeps working for its own orders
    const lead = await makeTeacher(); // the first teacher at a new school is its admin
    expect((await operatorNoticeFor(lead.orgId!))?.key).toBe("company");
    await answerOperatorChange(lead.id, true);
    expect(await operatorNoticeFor(lead.orgId!)).toBeNull();
    // put things back for the rest of the suite
    await d.update(entities).set({ isDefault: true }).where(eq(entities.key, "ckf"));
    await d.update(entities).set({ isDefault: false, active: false }).where(eq(entities.key, "company"));
  });

  it("keeps student Curie.AI off at a pilot school until its DPA is signed", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    const t = await makeTeacher();
    expect(await studentCurieAllowed(t.orgId)).toBe(true);
    await addSchoolToProgram(admin, p.id, t.orgId!);
    expect(await studentCurieAllowed(t.orgId)).toBe(false);
    const [ckf] = await d.select().from(entities).where(eq(entities.key, "ckf"));
    await d.insert(agreements).values({ orgId: t.orgId!, entityId: ckf.id, kind: "dpa", version: "CA-NDPA 2", signerName: "Principal" });
    expect(await studentCurieAllowed(t.orgId)).toBe(true);
  });

  it("redeem step 2: switches the kit on in my classes, and admins can give it to the whole school", async () => {
    const d = await db();
    const t = await makeTeacher();
    const c = await createClass(t.id, t.orgId!, "Period 2");
    const answerKey = await content("luminol-unit-screen");
    expect(await addKitToMyClasses(t.id, "luminol")).toBe(1);
    const on = await d.select().from(classAssignments).where(eq(classAssignments.classId, c.id));
    expect(on.length).toBeGreaterThan(3);
    expect(on.some((a) => a.contentId === answerKey.id)).toBe(false); // the answer key stays off
    const colleague = await addColleague(t.orgId!, { approve: true });
    expect(await addKitToSchool(colleague.id, "luminol")).toBe(false); // not an admin
    expect(await addKitToSchool(t.id, "luminol")).toBe(true);
    expect((await activeGrants({ kind: "teacher", teacherId: colleague.id, orgId: t.orgId })).kitIds.size).toBe(1);
  });
});
