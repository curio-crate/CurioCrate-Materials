import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { entities, programSchools, programs, quotes } from "@/db/schema";
import { activeGrants } from "@/lib/access";
import { addSchoolToProgram } from "@/lib/pilot";
import { renderQuotePdf } from "@/lib/quote-pdf";
import { approveQuote, attachPo, createQuote, getQuote, offerFor, priceOrder } from "@/lib/store";
import { freshDb } from "./helpers/db";
import { addColleague, makeTeacher } from "./helpers/factory";

const admin = { adminId: "00000000-0000-0000-0000-000000000001", email: "staff@curiocrate.test" };

describe("pricing", () => {
  it("uses free units first, then the price book, and caps paid units", () => {
    expect(priceOrder({ quantity: 100, unitCents: 450, freeLeft: 33, paidCapLeft: 67 })).toMatchObject({ freeUnits: 33, paidUnits: 67, subtotalCents: 30150, totalCents: 30150, capped: false });
    expect(priceOrder({ quantity: 120, unitCents: 450, freeLeft: 33, paidCapLeft: 67 })).toMatchObject({ quantity: 100, paidUnits: 67, capped: true });
    expect(priceOrder({ quantity: 10, unitCents: 450, freeLeft: 0, paidCapLeft: null, taxBps: 1025 })).toMatchObject({ subtotalCents: 4500, taxCents: 461, totalCents: 4961 });
    expect(priceOrder({ quantity: 5, unitCents: 450, freeLeft: 33, paidCapLeft: 67 })).toMatchObject({ freeUnits: 5, totalCents: 0 });
  });
});

describe("the pilot store", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("is seeded with CKF as the default seller and the ABC Unified pilot", async () => {
    const d = await db();
    const [ckf] = await d.select().from(entities).where(eq(entities.key, "ckf"));
    expect(ckf).toMatchObject({ legalName: "Connect Key Foundation", taxStatus: "nonprofit", isDefault: true, active: true });
    const [p] = await d.select().from(programs);
    expect(p).toMatchObject({ freePerSchool: 33, maxPaidPerSchool: 67, entityId: ckf.id });
  });

  it("quotes a non-pilot school at list price from the default seller", async () => {
    const t = await makeTeacher();
    const q = await createQuote(t.id, "luminol", 12, "po");
    expect(q).toMatchObject({ quantity: 12, freeUnits: 0, unitCents: 450, totalCents: 5400, status: "sent" });
    expect(q.number).toMatch(/^Q-\d{4}-\d{4}$/);
    const row = await getQuote(q.id, t.orgId);
    expect(row?.entity.key).toBe("ckf");
    const pdf = await renderQuotePdf(row!);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    // another school can't read it
    const other = await makeTeacher();
    expect(await getQuote(q.id, other.orgId)).toBeNull();
  });

  it("runs a pilot order: free kits first, PO, approval, and the kit attached to the whole school", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    await d.update(programs).set({ orderOpensAt: new Date(Date.now() - 86400_000), orderClosesAt: new Date(Date.now() + 86400_000) }).where(eq(programs.id, p.id));
    const t = await makeTeacher();
    await addSchoolToProgram(admin, p.id, t.orgId!);
    const offer = await offerFor(t.orgId!, "luminol");
    expect(offer?.pilot).toMatchObject({ open: true, freeLeft: 0, paidLeft: 67, kitCount: 33 });

    // The 33 free kits ship on their own; the order is for the 67 paid ones (more is capped at 67).
    const q = await createQuote(t.id, "luminol", 100, "po");
    expect(q).toMatchObject({ quantity: 67, freeUnits: 0, totalCents: 67 * 450, programId: p.id });
    expect(await attachPo(q.id, t.orgId!, "PO-2027-114", null)).toMatchObject({ status: "po_received", poNumber: "PO-2027-114" });

    const colleague = await addColleague(t.orgId!, { approve: true });
    // pilot schools own the kit from enrolment, so colleagues already have it
    const kitBefore = await activeGrants({ kind: "teacher", teacherId: colleague.id, orgId: t.orgId });
    expect(kitBefore.kitIds.size).toBe(1);
    expect(await approveQuote(admin, q.id)).toMatchObject({ status: "approved" });
    const kitAfter = await activeGrants({ kind: "teacher", teacherId: colleague.id, orgId: t.orgId });
    expect(kitAfter.kitIds.size).toBe(1);

    const [school] = await d.select().from(programSchools).where(eq(programSchools.orgId, t.orgId!));
    expect(school).toMatchObject({ freeUnits: 33, paidOrdered: 67 });
    expect((await offerFor(t.orgId!, "luminol"))?.pilot?.kitCount).toBe(100); // 33 → 100
    await expect(createQuote(t.id, "luminol", 1, "po")).rejects.toThrow(/Nothing left/);
    // approving twice does nothing
    expect(await approveQuote(admin, q.id)).toBeNull();
    const [after] = await d.select().from(quotes).where(eq(quotes.id, q.id));
    expect(after.status).toBe("approved");
  });

  it("refuses pilot orders outside the order window", async () => {
    const d = await db();
    const [p] = await d.select().from(programs);
    await d.update(programs).set({ orderOpensAt: new Date(Date.now() + 86400_000) }).where(eq(programs.id, p.id));
    const t = await makeTeacher();
    await addSchoolToProgram(admin, p.id, t.orgId!);
    await expect(createQuote(t.id, "luminol", 10, "po")).rejects.toThrow(/closed/);
  });
});
