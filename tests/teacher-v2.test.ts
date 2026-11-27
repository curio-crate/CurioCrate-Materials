import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { classAssignments, programs, quotes } from "@/db/schema";
import { createClass, joinClass } from "@/lib/classes";
import { addSchoolToProgram } from "@/lib/pilot";
import { addToCart, askForApproval, cartLines, computeMaterials, schoolOrderHistory, schoolStock, submitCart, updateCartLine } from "@/lib/school-orders";
import { approveQuote, deliverQuote, shipQuote } from "@/lib/store";
import { markTaught, resultsGrid, scheduleLesson, shareLesson, showAnswers, unitFor, upNext } from "@/lib/teach";
import { freshDb } from "./helpers/db";
import { addColleague, content, kit, makeTeacher } from "./helpers/factory";

const admin = { adminId: null, email: "staff@curiocrate.test" };

async function luminolUnit(classId: string | null, owned = true) {
  const k = await kit("luminol");
  return unitFor({ id: k.id, slug: k.slug, name: k.name }, classId, { kitIds: new Set(owned ? [k.id] : []), subscription: false, subscriptionEndsAt: null });
}

async function addStudents(code: string, n: number) {
  for (let i = 0; i < n; i++) await joinClass(code);
}

describe("the Teach screen", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("lists the unit A.0 to A.5 in order, the lab under A.3, the answer key kept apart", async () => {
    const u = await luminolUnit(null);
    expect(u.lessons.map((l) => l.section)).toEqual(["A.0", "A.1", "A.2", "A.3", "A.4", "A.5"]);
    const a3 = u.lessons.find((l) => l.section === "A.3")!;
    expect(a3.extraIds).toEqual([(await content("luminol-limit-lab")).id]);
    expect(u.answerKeyId).toBe((await content("luminol-unit-screen")).id);
    const locked = await luminolUnit(null, false);
    expect(locked.lessons.find((l) => l.section === "A.0")!.locked).toBe(false); // free
    expect(locked.lessons.find((l) => l.section === "A.2")!.locked).toBe(true);
  });

  it("shares, teaches, schedules and moves Up next, for the teacher's own classes only", async () => {
    const t = await makeTeacher();
    const other = await makeTeacher();
    const c = await createClass(t.id, t.orgId!, "Period 2");
    let u = await luminolUnit(c.id);
    expect(upNext(u)?.section).toBe("A.0");
    const a3 = u.lessons.find((l) => l.section === "A.3")!;
    expect(await shareLesson(other.id, c.id, a3.id, true)).toBe(false); // not their class
    expect(await shareLesson(t.id, c.id, a3.id, true)).toBe(true);
    const d = await db();
    const on = (await d.select().from(classAssignments).where(eq(classAssignments.classId, c.id))).map((r) => r.contentId);
    expect(on).toEqual(expect.arrayContaining([a3.id, ...a3.extraIds])); // the lab came with it
    const a0 = u.lessons[0];
    expect(await markTaught(t.id, c.id, a0.id, true)).toBe(true);
    u = await luminolUnit(c.id);
    expect(u.lessons[0].status).toBe("done");
    expect(u.lessons.find((l) => l.section === "A.3")!.status).toBe("shared");
    expect(upNext(u)?.section).toBe("A.1");
    // a scheduled lesson whose day has come jumps the queue
    await scheduleLesson(t.id, c.id, u.lessons[4].id, "2026-01-05");
    expect(upNext(await luminolUnit(c.id), "2026-01-06")?.section).toBe("A.4");
    expect(await scheduleLesson(t.id, c.id, u.lessons[4].id, "next week")).toBe(false);
    // the answer key can't be shared as a lesson, only shown with showAnswers
    expect(await shareLesson(t.id, c.id, u.answerKeyId!, true)).toBe(false);
    expect(await showAnswers(t.id, c.id, u.answerKeyId!, true)).toBe(true);
    expect(await showAnswers(t.id, c.id, a0.id, true)).toBe(false);
  });

  it("builds the results grid and counts without names", async () => {
    const t = await makeTeacher();
    const c = await createClass(t.id, t.orgId!, "Period 4");
    await addStudents(c.classCode, 3);
    const u = await luminolUnit(c.id);
    const g = await resultsGrid(c.id, u);
    expect(g.students).toHaveLength(3);
    expect(g.cells[0]).toHaveLength(6);
    expect(g.counts[3]).toEqual({ lesson: "A.3", done: 0, students: 3 });
    expect(JSON.stringify(g.counts)).not.toMatch(/nickname|displayName/);
  });
});

describe("School Orders", () => {
  beforeAll(async () => {
    await freshDb();
    const d = await db();
    await d.update(programs).set({ orderOpensAt: new Date(Date.now() - 86400_000), orderClosesAt: new Date(Date.now() + 86400_000) });
  });

  it("counts runs: pilot boxes, delivered refills, and a run per student when A.3 is taught", async () => {
    const d = await db();
    const t = await makeTeacher();
    const [p] = await d.select().from(programs);
    await addSchoolToProgram(admin, p.id, t.orgId!);
    expect(await schoolStock(t.orgId!, "luminol")).toMatchObject({ boxes: 33, refills: 0, runsUsed: 0, runsLeft: 33 });
    const c = await createClass(t.id, t.orgId!, "Period 1");
    await addStudents(c.classCode, 5);
    const u = await luminolUnit(c.id);
    await markTaught(t.id, c.id, u.lessons.find((l) => l.section === "A.3")!.id, true);
    expect(await schoolStock(t.orgId!, "luminol")).toMatchObject({ runsUsed: 5, runsLeft: 28 });
  });

  it("computes what a lesson needs against stock; only the run lesson uses refills", async () => {
    const d = await db();
    const t = await makeTeacher();
    const [p] = await d.select().from(programs);
    await addSchoolToProgram(admin, p.id, t.orgId!);
    const m = (await computeMaterials(t.orgId!, "luminol-a3-find-your-limit", [30, 30, 30, 30]))!;
    expect(m).toMatchObject({ usesRun: true, students: 120, runsNeeded: 120, runsLeft: 33, refillsToOrder: 87 });
    expect(m.refill?.unitCents).toBe(300); // pilot price book
    expect(m.totalCents).toBe(87 * 300);
    expect(m.order).toMatchObject({ item: "refill", quantity: 87 });
    // A school with no kits at all is offered kits (each brings a student's first run), not refills.
    const none = await makeTeacher();
    const fresh = (await computeMaterials(none.orgId!, "luminol-a3-find-your-limit", [30]))!;
    expect(fresh).toMatchObject({ refillsToOrder: 0, kitsToOrder: 30, order: { item: "kit", key: "LMN-KIT", quantity: 30 } });
    const reading = (await computeMaterials(t.orgId!, "luminol-a1-why-it-glows", [30]))!;
    expect(reading).toMatchObject({ usesRun: false, refillsToOrder: 0 });
  });

  it("shares one cart per school, never doubles on a clash, and only admins submit", async () => {
    const d = await db();
    const lead = await makeTeacher(); // first teacher at a school = its admin
    const lee = await addColleague(lead.orgId!, { approve: true });
    const stranger = await makeTeacher();
    expect(await addToCart(lee.id, { skuKey: "LMN-REFILL", quantity: 30, note: "Period 3, Ms. Lee", source: "lesson" })).toMatchObject({ ok: true, merged: false });
    const clash = await addToCart(lead.id, { skuKey: "LMN-REFILL", quantity: 20 });
    expect(clash).toMatchObject({ ok: false, clash: { quantity: 30 } });
    expect((await cartLines(lead.orgId!))[0].quantity).toBe(30); // nothing changed yet
    expect(await addToCart(lead.id, { skuKey: "LMN-REFILL", quantity: 20, merge: "add" })).toMatchObject({ ok: true, quantity: 50, merged: true });
    expect(await addToCart(lead.id, { skuKey: "LMN-REFILL", quantity: 40, merge: "larger" })).toMatchObject({ quantity: 50 });
    expect(await addToCart(lead.id, { skuKey: "LMN-KIT", quantity: 10 })).toMatchObject({ ok: true });
    expect(await cartLines(stranger.orgId!)).toHaveLength(0); // another school sees nothing
    const lineId = (await cartLines(lead.orgId!))[0].id;
    expect(await updateCartLine(stranger.id, lineId, 1)).toBe(false);
    expect(await submitCart(lee.id, "po")).toMatchObject({ ok: false });
    expect((await askForApproval(lee.id, "http://x")).ok).toBe(true);
    const sent = await submitCart(lead.id, "po");
    expect(sent).toMatchObject({ ok: true });
    if (!sent.ok) throw new Error();
    expect(sent.quotes).toHaveLength(2); // one quote per product
    expect(await cartLines(lead.orgId!)).toHaveLength(0);
    const history = await schoolOrderHistory(lead.orgId!);
    expect(history.map((h) => h.status)).toEqual(["Requested", "Requested"]);
    expect(history.find((h) => h.kind === "refill")!.forWho.join(" ")).toMatch(/Period 3, Ms. Lee/);
    // move one order along: approved → shipped → arrived, and it counts in stock
    const refillQuote = history.find((h) => h.kind === "refill")!;
    await approveQuote(admin, refillQuote.id);
    await shipQuote(admin, refillQuote.id, "UPS", "1Z1");
    await deliverQuote(admin, refillQuote.id);
    expect((await schoolOrderHistory(lead.orgId!)).find((h) => h.id === refillQuote.id)!.status).toBe("Arrived");
    expect((await schoolStock(lead.orgId!, "luminol")).refills).toBe(50);
    const [q] = await d.select().from(quotes).where(eq(quotes.id, refillQuote.id));
    expect(q.quantity).toBe(50);
  });
});
