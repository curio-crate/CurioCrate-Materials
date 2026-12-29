import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { programs, teachers } from "@/db/schema";
import { activeGrants } from "@/lib/access";
import { addSchoolToProgram, joinViaInvite, pilotForOrg, pilotSchoolsForEmail, setProgramDomain } from "@/lib/pilot";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

const admin = { adminId: "00000000-0000-0000-0000-000000000001", email: "staff@curiocrate.test" };

describe("pilot schools", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("gives an enrolled school the kit and the School plan, with no codes", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    const lead = await makeTeacher();
    const row = await addSchoolToProgram(admin, p.id, lead.orgId!);
    expect(row?.inviteCode).toMatch(/^[A-Z2-9]{10}$/);
    const g = await activeGrants({ kind: "teacher", teacherId: lead.id, orgId: lead.orgId });
    expect(g.kitIds.size).toBe(1);
    expect(g.subscription).toBe(true);
    expect(g.subscriptionEndsAt?.toISOString().slice(0, 10)).toBe("2027-07-01");
    expect(await addSchoolToProgram(admin, p.id, lead.orgId!)).toBeNull(); // only once
    expect((await pilotForOrg(lead.orgId!))?.school.freeUnits).toBe(33);
  });

  it("lets a new teacher join through the invite link, active straight away", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    const lead = await makeTeacher();
    const { inviteCode } = (await addSchoolToProgram(admin, p.id, lead.orgId!))!;
    const newbie = await makeTeacher({ school: null });
    const r = await joinViaInvite(newbie.id, inviteCode.toLowerCase());
    expect(r.ok).toBe(true);
    const [t] = await d.select().from(teachers).where(eq(teachers.id, newbie.id));
    expect(t).toMatchObject({ orgId: lead.orgId, membership: "active" });
    expect(t.termsAcceptedAt).not.toBeNull();
    const g = await activeGrants({ kind: "teacher", teacherId: newbie.id, orgId: t.orgId });
    expect(g.kitIds.size).toBe(1);
    // a teacher at another school is refused, not moved
    const other = await makeTeacher();
    expect(await joinViaInvite(other.id, inviteCode)).toMatchObject({ ok: false });
    expect(await joinViaInvite(newbie.id, "NOPENOPENO")).toMatchObject({ ok: false });
  });

  it("offers a district-domain teacher the pilot schools to pick from", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    await setProgramDomain(admin, p.id, "@ABCusd.us ");
    expect((await pilotSchoolsForEmail("ms.rivera@abcusd.us")).length).toBeGreaterThan(0);
    expect(await pilotSchoolsForEmail("someone@gmail.com")).toEqual([]);
  });
});
