import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { events, programSchools, programs } from "@/db/schema";
import { createClass, joinClass, markProgress } from "@/lib/classes";
import { addSchoolToProgram } from "@/lib/pilot";
import { checkinDue, pilotMetrics, pilotReportCsv, saveCheckin, suppress } from "@/lib/pilot-metrics";
import { approveQuote, createQuote } from "@/lib/store";
import { freshDb } from "./helpers/db";
import { content, makeTeacher } from "./helpers/factory";

const admin = { adminId: null, email: "staff@curiocrate.test" };

describe("pilot measurement (Phase 2)", () => {
  beforeAll(async () => {
    await freshDb();
    const d = await db();
    await d.update(programs).set({ orderOpensAt: new Date(Date.now() - 86400_000), orderClosesAt: new Date(Date.now() + 86400_000) });
  });

  it("asks for a check-in once a class finishes the lab, and not again after answering", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    const t = await makeTeacher();
    await addSchoolToProgram(admin, p.id, t.orgId!);
    expect(await checkinDue(t.id)).toBeNull();
    const c = await createClass(t.id, t.orgId!, "Period 1");
    const j = await joinClass(c.classCode);
    if (!j || j.full) throw new Error("join failed");
    const lab = await content("luminol-limit-lab");
    await markProgress(j.session.id, c.id, lab.id, true);
    expect(await checkinDue(t.id)).toMatchObject({ programId: p.id });
    await saveCheckin(t.id, { ran: true, setupMinutes: 12, broke: "", wouldBuy: "yes" });
    expect(await checkinDue(t.id)).toBeNull();
  });

  it("counts schools, quotes, POs and the conversion headline; refills don't use free kits", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    const t = await makeTeacher();
    await addSchoolToProgram(admin, p.id, t.orgId!);
    const refill = await createQuote(t.id, "luminol", 5, "po", "refill");
    expect(refill).toMatchObject({ freeUnits: 0, unitCents: 300, totalCents: 1500 });
    const kits = await createQuote(t.id, "luminol", 40, "po");
    expect(kits).toMatchObject({ freeUnits: 0, totalCents: 40 * 450 });
    await approveQuote(admin, kits.id);
    await approveQuote(admin, refill.id);
    const [school] = await d.select().from(programSchools).where(eq(programSchools.orgId, t.orgId!));
    expect(school).toMatchObject({ freeUnits: 33, paidOrdered: 40 }); // the refill didn't touch the kit counts
    const m = (await pilotMetrics(p.key))!;
    const row = m.rows.find((r) => r.orgId === t.orgId)!;
    expect(row).toMatchObject({ quotes: 1, refills: 1, converted: true });
    expect(m.total.converted).toBeGreaterThanOrEqual(1);
    const csv = pilotReportCsv(m);
    expect(csv).toContain("schools converted to paid orders,");
    expect(csv).not.toMatch(/@|Period 1/); // no names
    expect(suppress(3)).toBe("<10");
    expect(suppress(0)).toBe("0");
    expect(suppress(12)).toBe("12");
    const names = (await d.select({ n: events.name }).from(events)).map((e) => e.n);
    expect(names).toEqual(expect.arrayContaining(["school_license_added", "quote_created", "refill_ordered"]));
  });
});
