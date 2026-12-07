import { eq } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import { NextRequest } from "next/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { curieAiCalls, curieJobs, curieKitCatalog, curieYearPlans, curieYearPlanWeeks, entitlements, kits, organizations, studentSessions, teachers } from "@/db/schema";
import { createClass } from "@/lib/classes";
import { authorize, CurieError } from "@/lib/curie-ai/gateway";
import { buildIcs, escapeIcsText, foldIcsLine } from "@/lib/curie-ai/ics";
import { runJob } from "@/lib/curie-ai/jobs";
import type { Actor } from "@/lib/curie-ai/policy";
import { setTransportForTests } from "@/lib/curie-ai/providers";
import {
  calendarIcsEvents,
  createYearPlan,
  getPlanView,
  knownFor,
  listPlans,
  openPlanText,
  parseExtraction,
  readPlanRequest,
  runYearPlanJob,
  scanPlanText,
  schoolOrderList,
  sealPlanText,
  setYearPlanClockForTests,
  startMatch,
  teacherCalendar,
  updatePlan,
  updateWeek,
  type WeekView,
} from "@/lib/curie-ai/yearplan";
import { docxText, docxXmlToText, ExtractError, fileText, googleDocText, heuristicWeeks, parseGoogleDocUrl, setGoogleDocFetchForTests } from "@/lib/curie-ai/yearplan-extract";
import { buildCalendar, checkWeek, kitsNeeded, parseCalendar, pickLocal, rankCandidates, validateSchedule, type KitFacts, type PlanCalendar, type RuleContext } from "@/lib/curie-ai/yearplan-validate";
import { joinOrFail } from "./helpers/classes";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));

// Routes read the actor from the session; tests set it directly. after() is captured and drained by hand.
const session = vi.hoisted(() => ({ actor: { type: "guest", key: "guest", orgId: null } as Actor }));
vi.mock("@/lib/curie-ai/actor", () => ({ currentActor: async () => session.actor, anonymousId: () => "anon-test" }));
const pending = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void pending.push(fn) }));
async function drain() {
  while (pending.length) await pending.shift()!();
}

type Teacher = typeof teachers.$inferSelect;
const actorFor = (t: Teacher): Actor => ({ type: "teacher", key: `t:${t.id}`, orgId: t.orgId, teacherId: t.id });
const at = (iso: string) => () => new Date(`${iso}T12:00:00Z`);

let ada: Teacher;
let classId: string;
let nickname: string;

beforeAll(async () => {
  await freshDb();
  const d = await db();
  ada = await makeTeacher({ email: "ada.pemberton@hillcrest.test", school: "Hillcrest High" });
  await d.update(teachers).set({ name: "Ada Pemberton" }).where(eq(teachers.id, ada.id));
  ada = { ...ada, name: "Ada Pemberton" };
  const cls = await createClass(ada.id, ada.orgId!, "Chem P1");
  classId = cls.id;
  const a = await joinOrFail(cls.classCode);
  const b = await joinOrFail(cls.classCode);
  await d.update(studentSessions).set({ displayName: "Zephyrine Q." }).where(eq(studentSessions.id, a.session.id));
  await d.update(studentSessions).set({ displayName: "Bartholomew K." }).where(eq(studentSessions.id, b.session.id));
  nickname = a.session.nickname;

  // Our own catalog only: whatever a shared seed put there would change which kits match.
  await d.delete(curieKitCatalog);
  const [platformKit] = await d.select().from(kits).limit(1);
  const base = { subject: "Chemistry", course: "HS Chemistry", keywords: [] as string[], safetyLevel: "Goggles required", leadTimeDays: 10, classPeriods: 2 };
  await d.insert(curieKitCatalog).values([
    { ...base, kitId: "YP-ATOM", name: "Atom Builder Kit", summary: "Build atoms and isotopes.", ngssPe: ["HS-PS1-1"], topics: ["atomic structure", "isotopes"], teacherGuideUrl: "https://materials.curiocrate.org/guides/atom" },
    { ...base, kitId: "YP-BOND", name: "Bonding Kit", summary: "Model bonds.", ngssPe: ["HS-PS1-2"], topics: ["bonding", "molecules"], prerequisites: ["YP-ATOM"] },
    { ...base, kitId: "YP-RATES", name: "Reaction Rates Kit", summary: "Vary temperature; time reactions.", ngssPe: ["HS-PS1-5"], topics: ["reaction rate", "catalysts", "temperature"], groupSize: 4, unitsPerKit: 8 },
    { ...base, kitId: "YP-OWNED", kitRef: platformKit.id, name: "Catalyst Race Kit", summary: "Race catalysts.", ngssPe: ["HS-PS1-5"], topics: ["catalysts", "reaction rate"], classPeriods: 1 },
    { ...base, kitId: "YP-LONG", name: "Calorimetry Week", summary: "A week of heat.", ngssPe: ["HS-PS3-4"], topics: ["calorimetry"], classPeriods: 5 },
    { ...base, kitId: "YP-GAS", name: "Gas Laws Kit", summary: "Pressure and volume.", ngssPe: ["HS-PS3-4"], topics: ["gas laws", "pressure"] },
    { ...base, kitId: "YP-SLOW", name: "Stoichiometry Kit", summary: "Moles and mass.", ngssPe: ["HS-PS1-7"], topics: ["moles", "stoichiometry"], leadTimeDays: 60 },
    { ...base, kitId: "YP-OLD", name: "Old Rates Kit", summary: "Retired.", ngssPe: ["HS-PS1-5"], topics: ["reaction rate"], status: "retired" },
  ]);
  await d.insert(entitlements).values({ orgId: ada.orgId!, kind: "kit", kitId: platformKit.id, source: "manual", sourceRef: `yp-${ada.id}` });
});

afterEach(() => {
  setTransportForTests(null);
  setGoogleDocFetchForTests(null);
  setYearPlanClockForTests(null);
  delete process.env.CURIE_KEY_PLANNER;
  delete process.env.CURIE_MODEL_PLANNER;
});

// Aug 17 – Oct 16 2026: Labor Day off, the week of Sep 21 is testing.
const CAL: PlanCalendar = { startDate: "2026-08-17", endDate: "2026-10-16", holidays: [{ start: "2026-09-07", end: "2026-09-07" }], testingWeeks: ["2026-09-21"] };
const CAL_BODY = { start_date: "2026-08-17", end_date: "2026-10-16", holidays: [{ start: "2026-09-07", end: "2026-09-07" }], testing_weeks: ["2026-09-23"] };
const PLAN = `Chemistry year plan
Unit 1: Atomic Structure (2 weeks)
atomic structure, isotopes, HS-PS1-1
Unit 2: Bonding (2 weeks)
bonding, molecules HS-PS1-2
Unit 3: Kinetics (3 weeks)
reaction rate, catalysts, temperature HS-PS1-5`;

// ---------------------------------------------------------------- calendar maths

describe("calendar", () => {
  it("builds Monday weeks with holidays, testing weeks and partial first and last weeks", () => {
    const weeks = buildCalendar({ startDate: "2026-08-19", endDate: "2026-09-17", holidays: [{ start: "2026-09-07", end: "2026-09-07" }, { start: "2026-08-27", end: "2026-08-28" }], testingWeeks: ["2026-09-16"] });
    expect(weeks).toEqual([
      { weekStart: "2026-08-17", teachingDays: 3, testing: false }, // starts Wednesday
      { weekStart: "2026-08-24", teachingDays: 3, testing: false }, // Thu–Fri off
      { weekStart: "2026-08-31", teachingDays: 5, testing: false },
      { weekStart: "2026-09-07", teachingDays: 4, testing: false }, // Labor Day
      { weekStart: "2026-09-14", teachingDays: 0, testing: true }, // a Wednesday normalized to its Monday
    ]);
    expect(buildCalendar(CAL).map((w) => w.teachingDays)).toEqual([5, 5, 5, 4, 5, 0, 5, 5, 5]);
  });

  it("parses the teacher's calendar and refuses bad ones", () => {
    const ok = parseCalendar({ ...CAL_BODY, holidays: ["2026-11-26", { start: "2026-12-21", end: "2027-01-01" }] });
    expect(ok.ok && ok.calendar.holidays).toEqual([{ start: "2026-11-26", end: "2026-11-26" }, { start: "2026-12-21", end: "2027-01-01" }]);
    expect(ok.ok && ok.calendar.testingWeeks).toEqual(["2026-09-21"]);
    expect(parseCalendar({ start_date: "2026-09-01", end_date: "2026-08-01" }).ok).toBe(false);
    expect(parseCalendar({ start_date: "2026-02-30", end_date: "2026-08-01" }).ok).toBe(false);
    expect(parseCalendar({ start_date: "2026-08-01", end_date: "2028-08-01" }).ok).toBe(false); // too many weeks
    expect(parseCalendar({ ...CAL_BODY, holidays: [{ start: "2026-09-08", end: "2026-09-07" }] }).ok).toBe(false);
    expect(parseCalendar(null).ok).toBe(false);
  });
});

// ---------------------------------------------------------------- reading plans

/** A minimal .docx: a paragraph, a table row, entities, a tab and a line break. */
function makeDocx(body: string) {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  return zipSync({ "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'), "word/document.xml": strToU8(xml) });
}
const p = (...runs: string[]) => `<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr>${runs.map((r) => `<w:r><w:t xml:space="preserve">${r}</w:t></w:r>`).join("")}</w:p>`;
/** A copy backed by a plain ArrayBuffer (what File accepts). */
const bytes = (b: Uint8Array) => new Uint8Array(b);
const cell = (t: string) => `<w:tc><w:tcPr><w:tcW w:w="2000"/></w:tcPr>${p(t)}</w:tc>`;

describe("plan sources", () => {
  it("reads a .docx built in the test (paragraphs, tables, entities)", async () => {
    const docx = makeDocx(`${p("Unit 1: Atoms ", "&amp; Isotopes")}<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c &lt;3</w:t></w:r></w:p><w:tbl><w:tr>${cell("Week 3")}${cell("Kinetics")}${cell("HS-PS1-5")}</w:tr></w:tbl><w:p/>`);
    expect(docxText(docx)).toBe("Unit 1: Atoms & Isotopes\na\tb\nc <3\nWeek 3 | Kinetics | HS-PS1-5");
    const viaFile = await fileText(new File([bytes(docx)], "plan.docx"));
    expect(viaFile.kind).toBe("docx");
    expect(viaFile.text).toContain("Week 3 | Kinetics");
    expect(docxXmlToText("<w:p><w:r><w:t>&#x41;&#66;</w:t></w:r></w:p>")).toBe("AB\n");
    expect(() => docxText(zipSync({ "other.txt": strToU8("hi") }))).toThrow(ExtractError);
    await expect(fileText(new File([new Uint8Array([1, 2, 3])], "plan.doc"))).rejects.toThrow(/\.docx/);
    await expect(fileText({ name: "big.pdf", size: 6 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) })).rejects.toThrow(/5 MB/);
  });

  it("reads a PDF's text layer", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage();
    page.drawText("Unit 1: Atomic Structure HS-PS1-1", { x: 50, y: 700, size: 14, font });
    page.drawText("Week 3: Kinetics, reaction rate", { x: 50, y: 670, size: 14, font });
    const r = await fileText(new File([bytes(await pdf.save())], "plan.pdf"));
    expect(r.kind).toBe("pdf");
    expect(r.text).toContain("Atomic Structure HS-PS1-1");
    expect(r.text).toContain("Kinetics");
    await expect(fileText(new File([bytes(strToU8("%PDF-1.7 broken"))], "x.pdf"))).rejects.toThrow(/Paste/);
  });

  it("accepts only docs.google.com/document/d/<id> links", () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-ab";
    expect(parseGoogleDocUrl(`https://docs.google.com/document/d/${id}/edit?usp=sharing`)).toBe(id);
    expect(parseGoogleDocUrl(`https://docs.google.com/document/d/${id}`)).toBe(id);
    for (const bad of [
      `http://docs.google.com/document/d/${id}/edit`,
      `https://docs.google.com.evil.test/document/d/${id}/edit`,
      `https://evil.test/document/d/${id}/edit`,
      `https://docs.google.com:8443/document/d/${id}/edit`,
      `https://user:pw@docs.google.com/document/d/${id}/edit`,
      `https://docs.google.com/spreadsheets/d/${id}/edit`,
      `https://docs.google.com/document/d/short/edit`,
      `https://drive.google.com/file/d/${id}/view`,
      "file:///etc/passwd",
      "not a url",
    ])
      expect(parseGoogleDocUrl(bad)).toBeNull();
  });

  it("fetches a public Google Doc as text, refuses private docs and other hosts", async () => {
    const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-ab";
    const link = `https://docs.google.com/document/d/${id}/edit`;
    const seen: { url: string; redirect?: string }[] = [];
    setGoogleDocFetchForTests(async (url, init) => {
      seen.push({ url, redirect: init.redirect });
      if (url.includes("/export")) return new Response(null, { status: 307, headers: { location: "https://doc-0s-1a-docs.googleusercontent.com/dl/abc" } });
      return new Response("﻿Unit 1: Atoms\r\nHS-PS1-1", { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
    });
    expect(await googleDocText(link)).toBe("Unit 1: Atoms\nHS-PS1-1");
    expect(seen[0]).toEqual({ url: `https://docs.google.com/document/d/${id}/export?format=txt`, redirect: "manual" });

    setGoogleDocFetchForTests(async () => new Response(null, { status: 302, headers: { location: "https://accounts.google.com/ServiceLogin?continue=x" } }));
    await expect(googleDocText(link)).rejects.toThrow(/isn't shared/);
    setGoogleDocFetchForTests(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    await expect(googleDocText(link)).rejects.toThrow(/isn't shared/);
    setGoogleDocFetchForTests(async () => new Response("<html>sign in</html>", { status: 200, headers: { "content-type": "text/html" } }));
    await expect(googleDocText(link)).rejects.toThrow(/isn't shared/);
    setGoogleDocFetchForTests(async () => new Response("nope", { status: 404 }));
    await expect(googleDocText(link)).rejects.toThrow(/isn't shared/);
    let called = false;
    setGoogleDocFetchForTests(async () => {
      called = true;
      return new Response("x");
    });
    await expect(googleDocText("https://evil.test/document/d/" + id)).rejects.toThrow(/docs\.google\.com/);
    expect(called).toBe(false);
  });

  it("the heuristic stand-in reads units, durations, week lines and dates", () => {
    const cal = buildCalendar(CAL);
    const byUnit = heuristicWeeks(PLAN, cal);
    expect(byUnit.map((w) => w.unit)).toEqual(["Atomic Structure", "Atomic Structure", "Bonding", "Bonding", "Kinetics", "Testing week", "Kinetics", "Kinetics", ""]);
    expect(byUnit[0]).toMatchObject({ topics: ["atomic structure", "isotopes"], ngssPe: ["HS-PS1-1"] });

    const weekly = heuristicWeeks("Unit 1: Matter\nWeek 1: lab safety, density HS-PS1-3\nWeek 3 | Kinetics | HS-PS1-5 | rates\nOct 5: Gases, pressure", cal);
    expect(weekly[0]).toMatchObject({ unit: "Matter", topics: ["lab safety", "density"], ngssPe: ["HS-PS1-3"] });
    expect(weekly[1].unit).toBe("Matter"); // runs up to the next anchored line
    expect(weekly[2]).toMatchObject({ unit: "Kinetics", topics: ["rates"], ngssPe: ["HS-PS1-5"] });
    expect(weekly.find((w) => w.weekStart === "2026-10-05")).toMatchObject({ unit: "Matter", topics: ["Gases", "pressure"] });

    const even = heuristicWeeks("Atoms\nBonds", buildCalendar({ startDate: "2026-08-17", endDate: "2026-09-11", holidays: [], testingWeeks: [] }));
    expect(even.map((w) => w.unit)).toEqual(["Atoms", "Atoms", "Bonds", "Bonds"]);
  });

  it("reads upload requests: JSON or FormData, one source only", async () => {
    const json = (body: unknown) => new Request("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const input = await readPlanRequest(json({ title: " My  plan ", text: PLAN, calendar: CAL_BODY, kits_per_week: 2, allow_repeats: true, class_id: classId }), { requireSource: true, requireCalendar: true });
    expect(input).toMatchObject({ title: "My plan", source: { kind: "paste" }, calendar: CAL, kitsPerWeek: 2, allowRepeats: true, classId });
    await expect(readPlanRequest(json({ text: PLAN, gdoc_url: "https://docs.google.com/document/d/x", calendar: CAL_BODY }), { requireSource: true, requireCalendar: true })).rejects.toThrow(/one way/);
    await expect(readPlanRequest(json({ text: PLAN, calendar: CAL_BODY, kits_per_week: 4 }), { requireSource: true, requireCalendar: true })).rejects.toThrow(/1, 2 or 3/);
    await expect(readPlanRequest(json({ text: PLAN }), { requireSource: true, requireCalendar: true })).rejects.toThrow(/calendar/);
    const form = new FormData();
    form.set("calendar", JSON.stringify(CAL_BODY));
    form.set("file", new File([bytes(makeDocx(p("Unit 1: Atomic Structure (2 weeks)") + p("isotopes HS-PS1-1")))], "plan.docx"));
    const fromForm = await readPlanRequest(new Request("http://localhost/x", { method: "POST", body: form }), { requireSource: true, requireCalendar: true });
    expect(fromForm.source).toEqual({ kind: "docx", text: "Unit 1: Atomic Structure (2 weeks)\nisotopes HS-PS1-1" });
  });
});

// ---------------------------------------------------------------- the hard rules (pure)

const facts = (kitId: string, o: Partial<KitFacts> = {}): KitFacts => ({ kitId, status: "active", classPeriods: 2, prerequisites: [], leadTimeDays: 10, ...o });
const ctxWith = (o: Partial<RuleContext> = {}): RuleContext => ({
  catalog: new Map([facts("A"), facts("B", { prerequisites: ["A"] }), facts("LONG", { classPeriods: 5 }), facts("OLD", { status: "retired" }), facts("SLOW", { leadTimeDays: 30 }), facts("MINE", { leadTimeDays: 30 })].map((k) => [k.kitId, k])),
  owned: new Set(["MINE"]),
  kitsPerWeek: 1,
  allowRepeats: false,
  today: "2026-09-01",
  ...o,
});
const wk = (weekStart: string, kitId: string | null, o: { slot?: number; teachingDays?: number; fixed?: boolean } = {}) => ({ weekStart, slot: o.slot ?? 0, teachingDays: o.teachingDays ?? 5, kitId, fitReason: kitId ? "fits" : null, confidence: kitId ? ("high" as const) : null, fixed: o.fixed });

describe("validation rules", () => {
  it("flags invented and retired kits", () => {
    const [invented, retired] = validateSchedule([wk("2026-10-05", "NOPE-1"), wk("2026-10-12", "old")], ctxWith());
    expect(invented).toMatchObject({ kitId: null, state: "flagged", flag: "NOPE-1 isn't a kit in the catalog." });
    expect(retired).toMatchObject({ kitId: null, state: "flagged", flag: "OLD has been retired from the catalog." });
  });

  it("checks periods against teaching days", () => {
    const [w] = validateSchedule([wk("2026-10-05", "LONG", { teachingDays: 4 })], ctxWith());
    expect(w.flag).toBe("LONG needs 5 class periods, and this week has 4 teaching days.");
    expect(validateSchedule([wk("2026-10-05", "LONG", { teachingDays: 5 })], ctxWith())[0].state).toBe("proposed");
  });

  it("needs prerequisites in an earlier week (or owned)", () => {
    const same = validateSchedule([wk("2026-10-05", "B"), wk("2026-10-12", "A")], ctxWith());
    expect(same[0].flag).toBe("B needs A first. Schedule A in an earlier week.");
    expect(same[1].kitId).toBe("A");
    const ordered = validateSchedule([wk("2026-10-05", "A"), wk("2026-10-12", "B")], ctxWith());
    expect(ordered.map((w) => w.kitId)).toEqual(["A", "B"]);
    const owned = validateSchedule([wk("2026-10-12", "B")], ctxWith({ owned: new Set(["A"]) }));
    expect(owned[0].kitId).toBe("B");
    // A fixed (locked or past) week counts as scheduled.
    expect(validateSchedule([wk("2026-08-10", "A", { fixed: true }), wk("2026-10-12", "B")], ctxWith())).toHaveLength(1);
    expect(validateSchedule([wk("2026-08-10", "A", { fixed: true }), wk("2026-10-12", "B")], ctxWith())[0].kitId).toBe("B");
  });

  it("refuses repeats unless allowed, and more kits than kits_per_week", () => {
    const rep = validateSchedule([wk("2026-10-05", "A"), wk("2026-10-12", "A")], ctxWith());
    expect(rep[1].flag).toBe("A is already scheduled for the week of 2026-10-05.");
    expect(validateSchedule([wk("2026-10-05", "A"), wk("2026-10-12", "A")], ctxWith({ allowRepeats: true }))[1].kitId).toBe("A");
    const two = validateSchedule([wk("2026-10-05", "A"), wk("2026-10-05", "LONG", { slot: 1 })], ctxWith());
    expect(two[1].flag).toBe("This week already has 1 kit, the most your plan allows.");
    expect(validateSchedule([wk("2026-10-05", "A"), wk("2026-10-05", "LONG", { slot: 1 })], ctxWith({ kitsPerWeek: 2 }))[1].kitId).toBe("LONG");
  });

  it("checks lead time; owned kits need no order; numbers come from the catalog", () => {
    const late = validateSchedule([wk("2026-09-21", "SLOW")], ctxWith());
    expect(late[0].flag).toBe("SLOW can't arrive in time: it had to be ordered by 2026-08-22.");
    const fine = validateSchedule([wk("2026-10-12", "SLOW")], ctxWith())[0];
    expect(fine).toMatchObject({ kitId: "SLOW", periodsNeeded: 2, owned: false, orderBy: "2026-09-12", state: "proposed", flag: null });
    expect(validateSchedule([wk("2026-09-21", "MINE")], ctxWith())[0]).toMatchObject({ kitId: "MINE", owned: true, orderBy: null });
  });

  it("no kit means a reason, never a forced match", () => {
    expect(validateSchedule([wk("2026-10-05", null), wk("2026-10-12", null, { teachingDays: 0 })], ctxWith()).map((w) => w.fitReason)).toEqual(["No kit fits this week.", "No teaching days this week."]);
  });

  it("the stand-in ranks owned kits first and only picks kits that pass", () => {
    expect(rankCandidates(["a", "MINE", "b"], new Set(["MINE"]))).toEqual(["MINE", "A", "B"]);
    const cands = new Map([
      ["2026-10-05", [{ kitId: "SLOW", reason: "r", confidence: "high" as const }, { kitId: "MINE", reason: "owned", confidence: "low" as const }]],
      ["2026-10-12", [{ kitId: "MINE", reason: "owned", confidence: "high" as const }]],
      ["2026-09-07", [{ kitId: "SLOW", reason: "r", confidence: "high" as const }]],
    ]);
    const picks = pickLocal([wk("2026-10-05", null), wk("2026-10-12", null), wk("2026-09-07", null)], cands, ctxWith());
    expect(picks.map((x) => [x.weekStart, x.kitId])).toEqual([
      ["2026-09-07", null],
      ["2026-10-05", "MINE"],
      ["2026-10-12", null],
    ]);
    expect(picks[0].fitReason).toBe("No kit fits this week. SLOW can't arrive in time: it had to be ordered by 2026-08-08.");
    expect(picks[2].fitReason).toBe("No kit fits this week. MINE is already scheduled for the week of 2026-10-05.");
    expect(checkWeek({ weekStart: "2026-10-12", slot: 0, teachingDays: 5, kitId: null }, [], ctxWith())).toBeNull();
  });

  it("kits needed come from class size and the catalog", () => {
    expect(kitsNeeded(35, 4, 8)).toBe(2);
    expect(kitsNeeded(32, 4, 8)).toBe(1);
    expect(kitsNeeded(null, 4, 8)).toBe(1);
    expect(kitsNeeded(30, null, null)).toBe(1);
  });
});

// ---------------------------------------------------------------- ICS

describe("ics", () => {
  it("writes a valid all-day VCALENDAR with stable UIDs, escaping, folding and CRLF", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    const ev = { uid: "curie-p1-2026-02-08-0@materials.curiocrate.org", start: "2027-02-08", end: "2027-02-13", summary: "Rates, kinetics; and \\ more", description: `Unit: Kinetics\nOrder by 2027-01-29. ${"Long text é ".repeat(12)}` };
    const ics = buildIcs([ev], { name: "Curiocrate kits", now });
    expect(ics).toBe(buildIcs([ev], { name: "Curiocrate kits", now })); // deterministic
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/\n|\r/); // CRLF only
    expect(ics).toContain("UID:curie-p1-2026-02-08-0@materials.curiocrate.org\r\n");
    expect(ics).toContain("DTSTAMP:20261204T100000Z\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270208\r\nDTEND;VALUE=DATE:20270213\r\n");
    expect(ics).toContain("SUMMARY:Rates\\, kinetics\\; and \\\\ more\r\n");
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("DESCRIPTION:Unit: Kinetics\\nOrder by 2027-01-29. Long text é");
    expect(escapeIcsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    expect(foldIcsLine("x".repeat(160)).split("\r\n").map((l) => l.length)).toEqual([75, 75, 12]);
  });
});

// ---------------------------------------------------------------- the name scan and the live model path

const KEY = "test-planner-key-0a1b2c3d";
function goLive() {
  process.env.CURIE_KEY_PLANNER = KEY;
  process.env.CURIE_MODEL_PLANNER = "gemini-test-large";
}
const geminiReply = (obj: unknown) => new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(obj) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } }), { status: 200 });

describe("name scan and Gemini", () => {
  it("knows the roster, the teacher and the school, and scrubs them before storing", async () => {
    const known = await knownFor(ada.id);
    expect(known.people).toEqual(expect.arrayContaining(["Ada Pemberton", "Zephyrine Q.", "Bartholomew K."]));
    expect(known.places).toEqual(expect.arrayContaining(["Hillcrest High", nickname]));
    const s = scanPlanText(`Zephyrine Q. leads; ${nickname} keeps time; ada@hillcrest.test at Hillcrest High. Orbit and comets.`, known);
    expect(s.namesRemoved).toBe(3);
    expect(s.otherRemoved).toBe(1);
    expect(s.text).not.toMatch(/Zephyrine|Hillcrest|ada@/);
    expect(s.text).toContain("Orbit and comets"); // nickname words alone are left alone
    expect(openPlanText(sealPlanText("hello é"))).toBe("hello é");
    expect(sealPlanText("hello")).not.toContain("hello");
  });

  it("removes a roster name before the transport sees it; off-calendar weeks are discarded; invented kits are flagged", async () => {
    goLive();
    setYearPlanClockForTests(at("2026-08-01"));
    const sent: string[] = [];
    setTransportForTests(async (url, init) => {
      const body = String(init.body);
      sent.push(body);
      expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
      if (body.includes("Map the plan")) {
        return geminiReply({
          weeks: [
            { week_start: "2026-08-17", unit: "Atomic Structure", topics: ["isotopes", "atomic structure"], ngss_pe: ["HS-PS1-1", "bogus"], teaching_days: 99 },
            { week_start: "2026-08-19", unit: "Not a Monday", topics: [], ngss_pe: [] },
            { week_start: "2027-05-03", unit: "Off the calendar", topics: [], ngss_pe: [] },
          ],
        });
      }
      return geminiReply({ weeks: [{ week_start: "2026-08-17", slot: 0, kit_id: "YP-FAKE", fit_reason: "Invented", confidence: "high" }] });
    });
    const text = `Unit 1: Atomic Structure\nZephyrine Q. and Bartholomew K. run the isotope demo; questions to Ada Pemberton, Hillcrest High.`;
    const { plan, job, namesRemoved } = await createYearPlan(actorFor(ada), { source: { kind: "paste", text }, calendar: CAL });
    expect(namesRemoved).toBe(4);
    const d = await db();
    const [stored] = await d.select().from(curieYearPlans).where(eq(curieYearPlans.id, plan.id));
    expect(stored.sourceSealed).not.toContain("Atomic");
    expect(openPlanText(stored.sourceSealed)).not.toMatch(/Zephyrine|Bartholomew|Pemberton|Hillcrest/);

    expect(await runJob(job.id, runYearPlanJob)).toBe("done");
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(/Zephyrine|Bartholomew|Pemberton|Hillcrest/);
    expect(sent[0]).toContain("isotope demo");
    let view = (await getPlanView(actorFor(ada), plan.id)).plan;
    expect(view.status).toBe("extracted");
    expect(view.weeks).toHaveLength(9); // only the code's calendar weeks
    expect(view.weeks[0]).toMatchObject({ week_start: "2026-08-17", unit: "Atomic Structure", ngss_pe: ["HS-PS1-1"], teaching_days: 5 });

    const matchJob = await startMatch(actorFor(ada), plan.id);
    expect(await runJob(matchJob.id, runYearPlanJob)).toBe("done");
    view = (await getPlanView(actorFor(ada), plan.id)).plan;
    expect(view.status).toBe("ready");
    expect(view.weeks[0]).toMatchObject({ kit_id: null, state: "flagged", flag: "YP-FAKE isn't a kit in the catalog." });
    const calls = await d.select().from(curieAiCalls).where(eq(curieAiCalls.role, "planner"));
    expect(calls.some((c) => c.mode === "live" && c.keyName === "CURIE_KEY_PLANNER")).toBe(true);
    await d.delete(curieYearPlans).where(eq(curieYearPlans.id, plan.id));
  });

  it("parses the model's extraction strictly", () => {
    const cal = buildCalendar(CAL);
    expect(parseExtraction("nope", cal)).toBeNull();
    const m = parseExtraction({ weeks: [{ week_start: "2026-08-24", unit: "  Bonding  ", topics: ["a", 3, "a"], ngss_pe: ["hs-ps1-2"] }, null] }, cal)!;
    expect([...m.values()]).toEqual([{ weekStart: "2026-08-24", unit: "Bonding", topics: ["a"], ngssPe: ["HS-PS1-2"] }]);
  });

  it("a failed job marks the plan failed with a short message", async () => {
    goLive();
    setTransportForTests(async () => new Response("upstream says: Zephyrine", { status: 500 }));
    const { plan, job } = await createYearPlan(actorFor(ada), { source: { kind: "paste", text: PLAN }, calendar: CAL });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await runJob(job.id, runYearPlanJob);
    const logged = JSON.stringify(spy.mock.calls.map((c) => c.map(String)));
    spy.mockRestore();
    expect(logged).not.toContain("Zephyrine");
    const d = await db();
    const [row] = await d.select().from(curieYearPlans).where(eq(curieYearPlans.id, plan.id));
    expect(row.status).toBe("failed");
    expect(row.error).toMatch(/couldn't answer/);
    const [j] = await d.select().from(curieJobs).where(eq(curieJobs.id, job.id));
    expect(j.error).not.toContain("Zephyrine");
    await d.delete(curieYearPlans).where(eq(curieYearPlans.id, plan.id));
  });
});

// ---------------------------------------------------------------- the full flow (local stand-in, through the routes)

const req = (url: string, method: string, body?: unknown) => new NextRequest(`http://localhost${url}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const ctxOf = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });
const byWeek = (weeks: WeekView[], ws: string, slot = 0) => weeks.find((w) => w.week_start === ws && w.slot === slot)!;

describe("year plan flow (stand-in)", () => {
  let planId: string;

  it("a student gets 403 from authorize and from the routes", async () => {
    const student: Actor = { type: "student", key: "l:abc", orgId: ada.orgId, classId };
    await expect(authorize(student, "integrator.yearplan", "planner")).rejects.toBeInstanceOf(CurieError);
    await expect(authorize(student, "integrator.schedules.read")).rejects.toMatchObject({ code: "forbidden" });
    session.actor = student;
    const { POST } = await import("@/app/api/curie/integrator/year-plan/route");
    expect((await POST(req("/api/curie/integrator/year-plan", "POST", { text: PLAN, calendar: CAL_BODY }))).status).toBe(403);
    const { GET } = await import("@/app/api/curie/schedules/route");
    expect((await GET(req("/api/curie/schedules", "GET"))).status).toBe(403);
    expect(pending).toHaveLength(0);
  });

  it("uploads, extracts, lets the teacher fix a week, and matches", async () => {
    setYearPlanClockForTests(at("2026-08-01"));
    session.actor = actorFor(ada);
    const { POST } = await import("@/app/api/curie/integrator/year-plan/route");
    const res = await POST(req("/api/curie/integrator/year-plan", "POST", { title: "Chem 2026", text: `${PLAN}\nZephyrine Q. helps with demos.`, calendar: CAL_BODY, class_id: classId }));
    expect(res.status).toBe(202);
    const created = (await res.json()) as { plan_id: string; status: string; names_removed: number };
    expect(created).toMatchObject({ status: "extracting", names_removed: 1 });
    planId = created.plan_id;
    await drain();
    const { GET: getOne } = await import("@/app/api/curie/integrator/year-plan/[id]/route");
    let view = ((await (await getOne(req(`/x`, "GET"), ctxOf({ id: planId }))).json()) as { plan: { status: string; weeks: WeekView[] } }).plan;
    expect(view.status).toBe("extracted");
    expect(view.weeks.map((w) => [w.week_start, w.unit, w.teaching_days])).toEqual([
      ["2026-08-17", "Atomic Structure", 5],
      ["2026-08-24", "Atomic Structure", 5],
      ["2026-08-31", "Bonding", 5],
      ["2026-09-07", "Bonding", 4],
      ["2026-09-14", "Kinetics", 5],
      ["2026-09-21", "Testing week", 0],
      ["2026-09-28", "Kinetics", 5],
      ["2026-10-05", "Kinetics", 5],
      ["2026-10-12", "", 5],
    ]);

    // The teacher fixes the last week before matching.
    const { PATCH: patchWeek } = await import("@/app/api/curie/integrator/year-plan/[id]/weeks/[weekId]/route");
    const last = byWeek(view.weeks, "2026-10-12");
    const fixed = await patchWeek(req("/x", "PATCH", { unit: "Stoichiometry", topics: ["moles"], ngss_pe: ["hs-ps1-7"] }), ctxOf({ id: planId, weekId: last.id }));
    expect(fixed.status).toBe(200);
    expect((await patchWeek(req("/x", "PATCH", { ngss_pe: ["not a code"] }), ctxOf({ id: planId, weekId: last.id }))).status).toBe(400);

    const { POST: match } = await import("@/app/api/curie/integrator/year-plan/[id]/match/route");
    expect((await match(req("/x", "POST"), ctxOf({ id: planId }))).status).toBe(202);
    expect((await match(req("/x", "POST"), ctxOf({ id: planId }))).status).toBe(409); // already matching
    await drain();
    view = (await getPlanView(actorFor(ada), planId)).plan;
    expect(view.status).toBe("ready");
    expect(view.weeks.map((w) => w.kit_id)).toEqual(["YP-ATOM", null, "YP-BOND", null, "YP-OWNED", null, "YP-RATES", null, "YP-SLOW"]);
    expect(byWeek(view.weeks, "2026-08-24").fit_reason).toBe("No kit fits this week. YP-ATOM is already scheduled for the week of 2026-08-17.");
    expect(byWeek(view.weeks, "2026-09-21").fit_reason).toBe("No teaching days this week.");
    expect(byWeek(view.weeks, "2026-09-14")).toMatchObject({ owned: true, order_by: null, periods_needed: 1 });
    expect(byWeek(view.weeks, "2026-09-28")).toMatchObject({ owned: false, order_by: "2026-09-18", periods_needed: 2, confidence: "high", state: "proposed" });
    expect(byWeek(view.weeks, "2026-10-12")).toMatchObject({ kit_id: "YP-SLOW", order_by: "2026-08-13" });

    const list = await listPlans(actorFor(ada));
    expect(list.notices).toEqual([{ plan_id: planId, title: "Chem 2026", message: "Your schedule is ready." }]);
    const { POST: seen } = await import("@/app/api/curie/integrator/year-plan/[id]/seen/route");
    expect((await seen(req("/x", "POST"), ctxOf({ id: planId }))).status).toBe(200);
    expect((await listPlans(actorFor(ada))).notices).toEqual([]);
  });

  it("reviews: accept, swap (validated), clear, lock", async () => {
    setYearPlanClockForTests(at("2026-08-01"));
    const me = actorFor(ada);
    let weeks = (await getPlanView(me, planId)).plan.weeks;
    const id = (ws: string) => byWeek(weeks, ws).id;
    await updateWeek(me, planId, id("2026-08-17"), { action: "accept" });
    await updateWeek(me, planId, id("2026-09-14"), { action: "accept" });
    await updateWeek(me, planId, id("2026-08-31"), { action: "lock" });
    await expect(updateWeek(me, planId, id("2026-09-28"), { action: "swap", kit_id: "YP-OLD" })).rejects.toThrow(/retired/);
    await expect(updateWeek(me, planId, id("2026-09-28"), { action: "swap", kit_id: "YP-FAKE" })).rejects.toThrow(/isn't a kit/);
    await expect(updateWeek(me, planId, id("2026-09-07"), { action: "swap", kit_id: "YP-RATES" })).rejects.toThrow(/already scheduled/);
    await expect(updateWeek(me, planId, id("2026-09-07"), { action: "swap", kit_id: "YP-LONG" })).rejects.toMatchObject({ status: 422, message: "YP-LONG needs 5 class periods, and this week has 4 teaching days." });
    await expect(updateWeek(me, planId, id("2026-08-24"), { action: "accept" })).rejects.toThrow(/no kit/);
    await updateWeek(me, planId, id("2026-10-05"), { action: "swap", kit_id: "yp-long" });
    await updateWeek(me, planId, id("2026-10-05"), { action: "lock" });
    weeks = (await updateWeek(me, planId, id("2026-09-28"), { action: "clear" })).plan.weeks;
    expect(byWeek(weeks, "2026-10-05")).toMatchObject({ kit_id: "YP-LONG", state: "accepted", fit_reason: "Chosen by you.", locked: true, periods_needed: 5 });
    expect(byWeek(weeks, "2026-09-28")).toMatchObject({ kit_id: null, state: "cleared" });
    expect(byWeek(weeks, "2026-08-31")).toMatchObject({ kit_id: "YP-BOND", locked: true });

    // Another teacher can't see or change it.
    const other = await makeTeacher();
    await expect(getPlanView(actorFor(other), planId)).rejects.toMatchObject({ status: 404 });
    await expect(updateWeek(actorFor(other), planId, id("2026-08-17"), { action: "clear" })).rejects.toMatchObject({ status: 404 });
  });

  it("regenerates mid-year: past and locked weeks are kept, the rest is redone", async () => {
    setYearPlanClockForTests(at("2026-09-20"));
    session.actor = actorFor(ada);
    const { POST: regen } = await import("@/app/api/curie/integrator/year-plan/[id]/regenerate/route");
    const res = await regen(req("/x", "POST", { text: "Unit 1: Gases (10 weeks)\ngas laws, pressure HS-PS3-4" }), ctxOf({ id: planId }));
    expect(res.status).toBe(202);
    await drain();
    let weeks = (await getPlanView(actorFor(ada), planId)).plan.weeks;
    expect(weeks.map((w) => w.unit)).toEqual(["Atomic Structure", "Atomic Structure", "Bonding", "Bonding", "Kinetics", "Testing week", "Gases", "Kinetics", "Gases"]);
    const { POST: match } = await import("@/app/api/curie/integrator/year-plan/[id]/match/route");
    expect((await match(req("/x", "POST"), ctxOf({ id: planId }))).status).toBe(202);
    await drain();
    weeks = (await getPlanView(actorFor(ada), planId)).plan.weeks;
    expect(weeks.map((w) => [w.week_start, w.kit_id, w.state])).toEqual([
      ["2026-08-17", "YP-ATOM", "accepted"],
      ["2026-08-24", null, "proposed"],
      ["2026-08-31", "YP-BOND", "proposed"], // locked
      ["2026-09-07", null, "proposed"],
      ["2026-09-14", "YP-OWNED", "accepted"],
      ["2026-09-21", null, "proposed"],
      ["2026-09-28", null, "proposed"], // too late to order the gas kit for this week
      ["2026-10-05", "YP-LONG", "accepted"], // locked
      ["2026-10-12", "YP-GAS", "proposed"],
    ]);
    expect(byWeek(weeks, "2026-09-28").fit_reason).toBe("No kit fits this week. YP-GAS can't arrive in time: it had to be ordered by 2026-09-18.");
    expect(weeks.filter((w) => w.past).map((w) => w.week_start)).toEqual(["2026-08-17", "2026-08-24", "2026-08-31", "2026-09-07", "2026-09-14"]);

    // accept_all accepts what still passes.
    const r = await updatePlan(actorFor(ada), planId, { action: "accept_all" });
    expect(r).toMatchObject({ accepted: 2, flagged: 0 }); // YP-BOND (locked, proposed) and YP-GAS
  });

  it("exports the accepted weeks as the teacher's calendar and .ics", async () => {
    setYearPlanClockForTests(at("2026-09-20"));
    const cal = await teacherCalendar(actorFor(ada));
    expect(cal.map((w) => w.kit_id)).toEqual(["YP-ATOM", "YP-BOND", "YP-OWNED", "YP-LONG", "YP-GAS"]);
    const events = calendarIcsEvents(cal);
    expect(events[0]).toMatchObject({ uid: `${planId}-20260817-0@curiocrate.org`, start: "2026-08-17", end: "2026-08-22", summary: "Atom Builder Kit (YP-ATOM)", url: "https://materials.curiocrate.org/guides/atom" });
    session.actor = actorFor(ada);
    const { GET } = await import("@/app/api/curie/integrator/year-plan/calendar.ics/route");
    const res = await GET(req(`/api/curie/integrator/year-plan/calendar.ics?plan=${planId}`, "GET"));
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    const ics = await res.text();
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(5);
    expect(ics).toContain(`UID:${planId}-20261012-0@curiocrate.org\r\n`);
  });

  it("school admins read their own school's order list; teachers get 403; staff read any school", async () => {
    setYearPlanClockForTests(at("2026-09-20"));
    const d = await db();
    // A teacher at another school with one accepted week.
    const bea = await makeTeacher({ school: "Lakeside Prep" });
    const [plan] = await d.insert(curieYearPlans).values({ teacherId: bea.id, orgId: bea.orgId, title: "Bea's plan", sourceKind: "paste", sourceSealed: sealPlanText("x"), calendar: CAL, status: "ready" }).returning();
    await d.insert(curieYearPlanWeeks).values({ planId: plan.id, weekStart: "2026-10-12", unit: "Kinetics", kitId: "YP-RATES", state: "accepted" });

    const list = (await schoolOrderList(ada.orgId!))!;
    expect(list.org.name).toBe("Hillcrest High");
    expect(list.items.map((i) => i.kit_id)).toEqual(["YP-ATOM", "YP-BOND", "YP-OWNED", "YP-LONG", "YP-GAS"]);
    expect(list.items.find((i) => i.kit_id === "YP-OWNED")).toMatchObject({ status: "owned", order_by: null, kits_needed: 1, class_size: 2 });
    expect(list.items.find((i) => i.kit_id === "YP-GAS")).toMatchObject({ status: "needs_ordering", order_by: "2026-10-02", order_overdue: false, past: false });
    expect(JSON.stringify(list)).not.toMatch(/Zephyrine|Bartholomew/);
    expect(list.totals.find((t) => t.kit_id === "YP-GAS")).toMatchObject({ kits_needed: 1, weeks: 1, first_order_by: "2026-10-02" });

    const { GET } = await import("@/app/api/curie/schedules/route");
    const [adminT] = await d.update(teachers).set({ isOrgAdmin: true }).where(eq(teachers.id, (await makeTeacher({ school: null })).id)).returning();
    await d.update(teachers).set({ orgId: ada.orgId }).where(eq(teachers.id, adminT.id));
    session.actor = { type: "school_admin", key: `t:${adminT.id}`, orgId: ada.orgId, teacherId: adminT.id, isOrgAdmin: true };
    const mine = (await (await GET(req("/api/curie/schedules", "GET"))).json()) as { items: { kit_id: string }[] };
    expect(mine.items.map((i) => i.kit_id)).not.toContain("YP-RATES"); // Bea's school isn't theirs
    expect((await GET(req(`/api/curie/schedules?org=${bea.orgId}`, "GET"))).status).toBe(403);

    session.actor = actorFor(ada); // a teacher who isn't an org admin
    expect((await GET(req("/api/curie/schedules", "GET"))).status).toBe(403);

    session.actor = { type: "staff", key: "s:1", orgId: null, staffId: "1" };
    const theirs = (await (await GET(req(`/api/curie/schedules?org=${bea.orgId}`, "GET"))).json()) as { items: { kit_id: string; teacher_name: string }[] };
    expect(theirs.items.map((i) => i.kit_id)).toEqual(["YP-RATES"]);
    expect((await GET(req("/api/curie/schedules", "GET"))).status).toBe(400);
    const [lakeside] = await d.select().from(organizations).where(eq(organizations.id, bea.orgId!));
    expect(lakeside.name).toBe("Lakeside Prep");
    expect(theirs.items[0].teacher_name).toBe(bea.name);
  });
});
