import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { contentItems, curieAiCalls, curieKitCatalog, entitlements, kits, studentSessions, teachers } from "@/db/schema";
import { createClass } from "@/lib/classes";
import { validKitIds } from "@/lib/curie-ai/catalog";
import { authorize, CurieError } from "@/lib/curie-ai/gateway";
import { recommendForLesson, lessonKnown, periodsInRequest, validateFinal, type LessonRecommendation } from "@/lib/curie-ai/integrator-lesson";
import { cleanToolArgs, extractNgss, parseJsonLoose, topicWords } from "@/lib/curie-ai/integrator-shared";
import type { Actor } from "@/lib/curie-ai/policy";
import { setTransportForTests } from "@/lib/curie-ai/providers";
import { joinOrFail } from "./helpers/classes";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));

// The route reads the actor from the session; tests set it directly.
const session = vi.hoisted(() => ({ actor: { type: "guest", key: "guest", orgId: null } as Actor }));
vi.mock("@/lib/curie-ai/actor", () => ({ currentActor: async () => session.actor, anonymousId: () => "anon-test" }));

const KEY = "test-lookup-key-9f8e7d6c5b4a";
const MODEL = "gemini-test-small";

type Teacher = typeof teachers.$inferSelect;
const actorFor = (t: Teacher): Actor => ({ type: "teacher", key: `t:${t.id}`, orgId: t.orgId, teacherId: t.id });

let rosalind: Teacher;
let other: Teacher;
let otherClassId: string;
let ownClassId: string;
let nickname: string;

beforeAll(async () => {
  await freshDb();
  const d = await db();
  rosalind = await makeTeacher({ email: "rosalind.okafor@maplewood.test", school: "Maplewood High" });
  await d.update(teachers).set({ name: "Rosalind Okafor" }).where(eq(teachers.id, rosalind.id));
  rosalind = { ...rosalind, name: "Rosalind Okafor" };
  const cls = await createClass(rosalind.id, rosalind.orgId!, "Chem P2");
  ownClassId = cls.id;
  const a = await joinOrFail(cls.classCode);
  const b = await joinOrFail(cls.classCode);
  await d.update(studentSessions).set({ displayName: "Maya R." }).where(eq(studentSessions.id, a.session.id));
  await d.update(studentSessions).set({ displayName: "Jonah K." }).where(eq(studentSessions.id, b.session.id));
  nickname = a.session.nickname;

  other = await makeTeacher();
  otherClassId = (await createClass(other.id, other.orgId!, "Other class")).id;

  // A small catalog of our own (unique ids, so a later shared seed can't collide).
  const [platformKit] = await d.select().from(kits).limit(1);
  const base = { subject: "Chemistry", course: "HS Chemistry", keywords: [] as string[], safetyLevel: "Goggles required", safetyNotes: "Goggles and gloves for every step.", leadTimeDays: 10 };
  await d
    .insert(curieKitCatalog)
    .values([
      { ...base, kitId: "TEST-RATES", name: "Reaction Rates Kit", summary: "Vary temperature and concentration to measure reaction rate.", ngssPe: ["HS-PS1-5"], topics: ["reaction rate", "temperature", "catalysts"], keywords: ["kinetics", "concentration"], classPeriods: 2, teacherGuideUrl: "https://materials.curiocrate.org/guides/rates" },
      { ...base, kitId: "TEST-OWNED", kitRef: platformKit.id, name: "Catalyst Race Kit", summary: "Race catalysts against each other.", ngssPe: ["HS-PS1-5"], topics: ["catalysts", "reaction rate"], classPeriods: 1 },
      { ...base, kitId: "TEST-LONG", name: "Kinetics Deep Dive", summary: "A week of kinetics.", ngssPe: ["HS-PS1-5"], topics: ["reaction rate"], classPeriods: 5 },
      { ...base, kitId: "TEST-OLD", name: "Old Rates Kit", summary: "Retired.", ngssPe: ["HS-PS1-5"], topics: ["reaction rate", "catalysts"], classPeriods: 1, status: "retired", onlineLabUrl: "https://materials.curiocrate.org/labs/old" },
      { ...base, kitId: "TEST-PLANT", subject: "Biology", name: "Leaf Disk Kit", summary: "Floating leaf disks.", ngssPe: ["HS-LS1-5"], topics: ["photosynthesis", "light"], classPeriods: 3, onlineLabUrl: "https://materials.curiocrate.org/labs/leaf-disks" },
    ])
    .onConflictDoNothing();
  await d.insert(entitlements).values({ orgId: rosalind.orgId!, kind: "kit", kitId: platformKit.id, source: "manual", sourceRef: `test-${rosalind.id}` });
});

afterEach(() => {
  setTransportForTests(null);
  delete process.env.CURIE_KEY_LOOKUP;
  delete process.env.CURIE_MODEL_LOOKUP;
});

/** Live config for the lookup role, restored by afterEach (the suite never sets real keys). */
function goLive() {
  process.env.CURIE_KEY_LOOKUP = KEY;
  process.env.CURIE_MODEL_LOOKUP = MODEL;
}

type Sent = { url: string; headers: Record<string, string>; body: string };
/** A scripted Gemini: each reply is a list of parts; records every request. */
function fakeGemini(replies: Record<string, unknown>[][]) {
  const sent: Sent[] = [];
  let i = 0;
  setTransportForTests(async (url, init) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: String(init.body) });
    const parts = replies[Math.min(i++, replies.length - 1)];
    return new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 } }), { status: 200 });
  });
  return sent;
}

const LESSON = (nick: string) => `Kinetics lab day (HS-PS1-5).
Students vary temperature and concentration and time how fast the reaction goes; then compare catalysts.
Groups: Maya R. leads group 1, Jonah K. leads group 2, ${nick} keeps time.
Questions to Rosalind Okafor, rosalind.okafor@maplewood.test, Maplewood High room 12.`;

const ids = (r: LessonRecommendation[]) => r.map((x) => x.kit_id);

describe("integrator-shared helpers", () => {
  it("extracts NGSS codes and topic words", () => {
    expect(extractNgss("Covers hs-ps1-5, MS-PS1-2 and 4-PS3-2; again HS-PS1-5. Also 3-5-ETS1-1.")).toEqual(["HS-PS1-5", "MS-PS1-2", "4-PS3-2", "3-5-ETS1-1"]);
    const w = topicWords("Reaction rate lab: students measure reaction rate with temperature and catalysts. Temperature matters.");
    expect(w.slice(0, 3)).toEqual(["rate", "reaction", "temperature"]); // by count, then alphabetical
    expect(w).toContain("catalysts");
    expect(w).not.toContain("students");
  });

  it("parses fenced JSON and cleans the model's tool arguments", () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Sure! {"a":2} hope that helps')).toEqual({ a: 2 });
    expect(parseJsonLoose("nope")).toBeUndefined();
    expect(cleanToolArgs("search_kits", { ngss_pe: ["HS-PS1-5", 7, { x: 1 }], topics: "rates", class_periods: "2", subject: 3 })).toEqual({ ngss_pe: ["HS-PS1-5", "7"], topics: ["rates"], class_periods: 2 });
    expect(cleanToolArgs("get_kit", { kit_id: 42 })).toEqual({ kit_id: "" });
  });

  it("validates the final JSON tolerantly", () => {
    expect(validateFinal("x")).toBeNull();
    const v = validateFinal({ recommendations: [{ kit_id: "A-1", reason: "r", placement: "lunch" }, { nope: true }, { kit_id: "B-2", ngss_pe: ["HS-PS1-5"], placement: "hook" }] });
    expect(v?.recommendations).toEqual([
      { kit_id: "A-1", reason: "r", placement: "main_lab", ngss_pe: undefined, topic: undefined },
      { kit_id: "B-2", ngss_pe: "HS-PS1-5", placement: "hook", reason: undefined, topic: undefined },
    ]);
  });

  it("reads periods from a short request", () => {
    expect(periodsInRequest("something hands-on for reaction rates, 2 days")).toBe(2);
    expect(periodsInRequest("three class periods on gases")).toBe(3);
    expect(periodsInRequest("reaction rates")).toBeNull();
  });
});

describe("names to scrub", () => {
  it("covers the teacher, the roster and the school; list nicknames only as a phrase", async () => {
    const k = await lessonKnown(actorFor(rosalind));
    expect(k.people).toEqual(expect.arrayContaining(["Rosalind Okafor", "Maya R.", "Jonah K."]));
    expect(k.places).toEqual(expect.arrayContaining(["Maplewood High", nickname]));
    expect(k.people).not.toContain(nickname);
  });
});

describe("local stand-in (no live config)", () => {
  it("returns active catalog kits only, facts from the catalog, owned from entitlements", async () => {
    const before = (await (await db()).select().from(curieAiCalls).where(and(eq(curieAiCalls.actorKey, `t:${rosalind.id}`), eq(curieAiCalls.mode, "local")))).length;
    const r = await recommendForLesson(actorFor(rosalind), { lessonText: LESSON(nickname), periods: 2 });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("local");
    expect(r.recommendations.length).toBeGreaterThan(0);
    expect(r.recommendations.length).toBeLessThanOrEqual(3);
    const valid = await validKitIds(ids(r.recommendations));
    for (const rec of r.recommendations) {
      expect(valid.has(rec.kit_id)).toBe(true);
      expect(rec.periods_needed).toBeLessThanOrEqual(2);
      expect(rec.placement).toBe("main_lab");
      expect(rec.reason.length).toBeGreaterThan(0);
    }
    expect(ids(r.recommendations)).toEqual(expect.arrayContaining(["TEST-RATES", "TEST-OWNED"]));
    expect(ids(r.recommendations)).not.toContain("TEST-OLD");
    expect(ids(r.recommendations)).not.toContain("TEST-LONG");
    expect(r.recommendations.find((x) => x.kit_id === "TEST-OWNED")?.owned).toBe(true);
    expect(r.recommendations.find((x) => x.kit_id === "TEST-RATES")).toMatchObject({ owned: false, periods_needed: 2, safety_level: "Goggles required", ngss_pe: "HS-PS1-5" });
    expect(r.standards_found).toEqual(["HS-PS1-5"]);
    expect(r.details_removed).toBeGreaterThan(0);
    const after = (await (await db()).select().from(curieAiCalls).where(and(eq(curieAiCalls.actorKey, `t:${rosalind.id}`), eq(curieAiCalls.mode, "local")))).length;
    expect(after).toBe(before + 1);
  });

  it("says no kit fits instead of forcing one, and names the closest online lab", async () => {
    const r = await recommendForLesson(actorFor(rosalind), { request: "something on photosynthesis, 1 day" });
    if (!r.ok) throw new Error(r.error);
    expect(r.periods).toBe(1);
    expect(r.recommendations).toEqual([]);
    expect(r.none_fit_reason).toMatch(/more than 1 class period/);
    expect(r.closest_online_lab).toEqual({ kit_id: "TEST-PLANT", name: "Leaf Disk Kit", online_lab_url: "https://materials.curiocrate.org/labs/leaf-disks" });

    const none = await recommendForLesson(actorFor(rosalind), { request: "plate tectonics and earthquakes" });
    if (!none.ok) throw new Error(none.error);
    expect(none.recommendations).toEqual([]);
    expect(none.none_fit_reason).toBeTruthy();
    expect(none.closest_online_lab).toBeNull();
  });
});

describe("live path (faked Gemini)", () => {
  it("checks every kit_id, takes facts from the catalog, and sends no names; the key only in the header", async () => {
    goLive();
    const longReason = "Students change temperature and concentration and time the reaction. ".repeat(6);
    const sent = fakeGemini([
      [{ functionCall: { name: "search_kits", args: { ngss_pe: ["HS-PS1-5"], topics: ["reaction rate"] } } }],
      [{ text: "I found matching kits." }],
      [
        {
          text:
            "```json\n" +
            JSON.stringify({
              recommendations: [
                { kit_id: "FAKE-999", reason: "Invented", placement: "hook", periods_needed: 1 },
                { kit_id: "TEST-OLD", reason: "Retired", placement: "hook" },
                { kit_id: "test-rates", ngss_pe: "HS-PS1-5", topic: "reaction rate", reason: longReason, placement: "main_lab", periods_needed: 1, owned: true, safety_level: "none" },
                { kit_id: "TEST-RATES", reason: "Duplicate", placement: "extension" },
                { kit_id: "TEST-LONG", reason: "Too long for 2 periods", placement: "extension" },
                { kit_id: "TEST-OWNED", ngss_pe: "MS-PS1-2", reason: "Catalyst race as a hook.", placement: "hook" },
              ],
            }) +
            "\n```",
        },
      ],
    ]);
    const r = await recommendForLesson(actorFor(rosalind), { lessonText: LESSON(nickname), periods: 2, classId: ownClassId });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("live");
    expect(ids(r.recommendations)).toEqual(["TEST-RATES", "TEST-OWNED"]);
    const [rates, owned] = r.recommendations;
    expect(rates).toMatchObject({ name: "Reaction Rates Kit", periods_needed: 2, owned: false, safety_level: "Goggles required", placement: "main_lab", topic: "reaction rate", teacher_guide_url: "https://materials.curiocrate.org/guides/rates" });
    expect(rates.reason.length).toBeLessThanOrEqual(200);
    expect(owned).toMatchObject({ owned: true, periods_needed: 1, placement: "hook", ngss_pe: "HS-PS1-5" }); // the model's MS-PS1-2 isn't this kit's

    expect(sent).toHaveLength(3);
    // Round 2 carried the catalog tool's answer back to the model.
    expect(sent[1].body).toContain('"functionResponse"');
    expect(sent[1].body).toContain("TEST-RATES");
    // The final call asks for JSON with a schema and no tools.
    const last = JSON.parse(sent[2].body) as { tools?: unknown; generationConfig: { responseMimeType?: string } };
    expect(last.tools).toBeUndefined();
    expect(last.generationConfig.responseMimeType).toBe("application/json");

    for (const s of sent) {
      expect(s.headers["x-goog-api-key"]).toBe(KEY);
      expect(s.url).not.toContain(KEY);
      expect(s.body).not.toContain(KEY);
      for (const bad of ["Maya", "Jonah", "Rosalind", "Okafor", "rosalind.okafor@maplewood.test", "maplewood.test", "Maplewood High", nickname]) expect(s.body).not.toContain(bad);
    }
    // The lesson itself did reach the model (scrubbed), so the test isn't vacuous.
    expect(sent[0].body).toContain("time how fast the reaction goes");
    expect(sent[0].body).toContain("[name]");
    expect(sent[0].body).toContain("[email]");

    const live = await (await db()).select().from(curieAiCalls).where(and(eq(curieAiCalls.actorKey, `t:${rosalind.id}`), eq(curieAiCalls.mode, "live")));
    expect(live.length).toBeGreaterThanOrEqual(3);
    expect(live.every((c) => c.keyName === "CURIE_KEY_LOOKUP" && c.model === MODEL)).toBe(true);
  });

  it("an answer with only invented or retired kits becomes an honest 'no kit fits'", async () => {
    goLive();
    fakeGemini([[{ text: "Nothing in the catalog." }], [{ text: JSON.stringify({ recommendations: [{ kit_id: "CHEM-404", reason: "x", placement: "main_lab" }, { kit_id: "TEST-OLD", reason: "y", placement: "hook" }], none_fit_reason: "No kit covers plate tectonics." }) }]]);
    const r = await recommendForLesson(actorFor(rosalind), { request: "plate tectonics" });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("live");
    expect(r.recommendations).toEqual([]);
    expect(r.none_fit_reason).toBe("No kit covers plate tectonics.");
    expect(r.closest_online_lab).toBeNull();
  });

  it("an unusable model answer falls back to the catalog search, labelled local", async () => {
    goLive();
    fakeGemini([[{ text: "ok" }], [{ text: "not json at all" }]]);
    const r = await recommendForLesson(actorFor(rosalind), { request: "reaction rate and catalysts, 2 periods" });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("local");
    expect(r.notice).toBeTruthy();
    expect(ids(r.recommendations)).toContain("TEST-RATES");
  });

  it("a provider outage falls back to the catalog search", async () => {
    goLive();
    setTransportForTests(async () => new Response("down", { status: 503 }));
    const r = await recommendForLesson(actorFor(rosalind), { request: "reaction rate" });
    if (!r.ok) throw new Error(r.error);
    expect(r.mode).toBe("local");
    expect(r.notice).toMatch(/couldn't answer/);
  });
});

describe("input and ownership checks", () => {
  it("a teacher can't use another teacher's class", async () => {
    expect(await recommendForLesson(actorFor(rosalind), { request: "reaction rates", classId: otherClassId })).toEqual({ ok: false, error: "class" });
    expect(await recommendForLesson(actorFor(rosalind), { request: "reaction rates", classId: "not-a-uuid" })).toEqual({ ok: false, error: "class" });
    expect((await recommendForLesson(actorFor(rosalind), { request: "reaction rates", classId: ownClassId })).ok).toBe(true);
  });

  it("needs exactly one input, and caps the length", async () => {
    expect(await recommendForLesson(actorFor(rosalind), {})).toEqual({ ok: false, error: "input" });
    expect(await recommendForLesson(actorFor(rosalind), { request: "a", lessonText: "b" })).toEqual({ ok: false, error: "input" });
    expect(await recommendForLesson(actorFor(rosalind), { lessonText: "x".repeat(20_001) })).toEqual({ ok: false, error: "too_long" });
  });

  it("library items follow the teacher's access", async () => {
    const d = await db();
    expect(await recommendForLesson(actorFor(rosalind), { contentSlug: "no-such-lesson" })).toEqual({ ok: false, error: "not_found" });
    const [locked] = await d.select().from(contentItems).where(and(eq(contentItems.requiredTier, "subscription"), eq(contentItems.state, "published"))).limit(1);
    expect(locked).toBeTruthy();
    expect(await recommendForLesson(actorFor(other), { contentSlug: locked.slug })).toEqual({ ok: false, error: "no_access" });
    expect(await recommendForLesson({ type: "guest", key: "guest", orgId: null }, { contentSlug: locked.slug })).toEqual({ ok: false, error: "no_access" });
    const [free] = await d.select().from(contentItems).where(and(eq(contentItems.requiredTier, "free"), eq(contentItems.state, "published"))).limit(1);
    expect(free).toBeTruthy();
    expect((await recommendForLesson(actorFor(other), { contentSlug: free.slug })).ok).toBe(true);
  });
});

describe("who may use it", () => {
  const forbidden: Actor[] = [
    { type: "student", key: "l:abc", orgId: null, classId: "c" },
    { type: "guest", key: "guest", orgId: null },
    { type: "school_admin", key: "t:admin", orgId: null, teacherId: "x", isOrgAdmin: true },
  ];

  it("authorize: 403 for a student, a guest and a school admin; a teacher and staff pass", async () => {
    for (const a of forbidden) {
      const err = await authorize(a, "integrator.lesson", "lookup").catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CurieError);
      expect((err as CurieError).code).toBe("forbidden");
    }
    await expect(authorize(actorFor(rosalind), "integrator.lesson", "lookup")).resolves.toBeUndefined();
    await expect(authorize({ type: "staff", key: "s:1", orgId: null, staffId: "1" }, "integrator.lesson", "lookup")).resolves.toBeUndefined();
  });

  it("the route: 403 for each, 200 with recommendations for a teacher, 400 for a bad body", async () => {
    const { POST } = await import("@/app/api/curie/integrator/lesson/route");
    const call = (body: unknown) => POST(new NextRequest("http://localhost/api/curie/integrator/lesson", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    for (const a of forbidden) {
      session.actor = a;
      const res = await call({ request: "reaction rates" });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toBe("forbidden");
    }
    session.actor = actorFor(rosalind);
    const ok = await call({ request: "reaction rates and catalysts, 2 days" });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { mode: string; recommendations: LessonRecommendation[] };
    expect(body.mode).toBe("local");
    expect(ids(body.recommendations)).toContain("TEST-RATES");
    expect(JSON.stringify(body)).not.toContain(KEY);
    expect((await call({ request: "a", lessonText: "b" })).status).toBe(400);
    expect((await call({ request: "a", extra: 1 })).status).toBe(400);
    expect((await call({ request: "reaction rates", classId: otherClassId })).status).toBe(404);
  });
});
