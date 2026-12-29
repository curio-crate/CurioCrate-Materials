import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { auditLog, curieAiCalls, curieAiOrgSettings, curieAiSwitches, curieKitCatalog, entitlements, kits, organizations, teachers } from "@/db/schema";
import { catalogSeedRows, ensureCurieCatalog } from "@/content/curie-catalog";
import { getKit, ownedKitIds, searchKits, validKitIds } from "@/lib/curie-ai/catalog";
import { createCatalogKit, listSwitches, retireCatalogKit, setRoleSwitch, updateCatalogKit, validateCatalog } from "@/lib/curie-ai/catalog-admin";
import { envDisabledRoles, liveBlocker, roleConfig, roleStatus } from "@/lib/curie-ai/config";
import { authorize, callGemini, callNvidia, CurieError, curieErrorResponse, orgAiEnabled, recordLocal, roleEnabled, usageSince } from "@/lib/curie-ai/gateway";
import { orgAiState, setOrgAi, type OrgAdminViewer } from "@/lib/curie-ai/org-settings";
import { actorCan, allowed, questionAudience, type AccountType, type Actor, type Capability } from "@/lib/curie-ai/policy";
import { setTransportForTests, stripThinking } from "@/lib/curie-ai/providers";
import { mentionsAny, scrub } from "@/lib/curie-ai/scrub";
import type { StudioActor } from "@/lib/studio-audit";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));

// The org-settings route reads the session; tests set who is calling here.
const session = vi.hoisted(() => ({ actor: null as Actor | null, viewer: null as unknown }));
vi.mock("@/lib/curie-ai/actor", async (orig) => ({ ...(await orig<typeof import("@/lib/curie-ai/actor")>()), currentActor: async () => session.actor }));
vi.mock("@/lib/auth/viewer", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/viewer")>()), getViewer: async () => session.viewer }));

const ALL_CAPS: Capability[] = ["integrator.lesson", "integrator.yearplan", "integrator.schedules.read", "integrator.catalog.edit", "tutor.chat", "tutor.preview", "tutor.test", "questions.read", "questions.review", "ai.admin"];
const TYPES: AccountType[] = ["student", "teacher", "school_admin", "staff", "guest"];

// ---------------------------------------------------------------- env isolation

const ORIGINAL_ENV = { ...process.env };
const MANAGED = (k: string) => k.startsWith("CURIE_") || k === "VERCEL_ENV" || k === "REQUIRE_CLOUD";
function resetEnv() {
  for (const k of Object.keys(process.env)) if (MANAGED(k)) delete process.env[k];
}
function restoreEnv() {
  resetEnv();
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) if (MANAGED(k) && v !== undefined) process.env[k] = v;
}
beforeEach(resetEnv);
afterEach(() => {
  restoreEnv();
  setTransportForTests(null);
});

const GEMINI_KEY = "gk-TEST-0123456789-secret";
const NVIDIA_KEY = "nvapi-TEST-abcdef-secret";
const liveGemini = () => Object.assign(process.env, { CURIE_KEY_LOOKUP: GEMINI_KEY, CURIE_MODEL_LOOKUP: "gemini-2.5-flash" });
const liveNvidia = () => Object.assign(process.env, { CURIE_KEY_TUTOR: NVIDIA_KEY, CURIE_MODEL_TUTOR: "nvidia/science-model" });

const studio = (role: StudioActor["role"] = "admin"): StudioActor => ({ adminId: "00000000-0000-4000-8000-000000000001", role, email: `${role}@studio.test` });

async function teacherActor(): Promise<{ actor: Actor; teacherId: string; orgId: string }> {
  const t = await makeTeacher();
  return { actor: { type: "teacher", key: `t:${t.id}`, orgId: t.orgId, teacherId: t.id }, teacherId: t.id, orgId: t.orgId! };
}

async function expectCurieError(p: Promise<unknown>, code: string) {
  const e = await p.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e, `expected CurieError ${code}`).toBeInstanceOf(CurieError);
  expect((e as CurieError).code).toBe(code);
}

// ================================================================= scrub

describe("scrub", () => {
  it("removes emails, phone numbers, street addresses, self-introductions, long ids and uuids", () => {
    const r = scrub("Mail maria.lopez+lab@district.k12.ca.us or call (562) 555-0142 / +1 562-555-0199. We meet at 1200 Bellflower Blvd. My name is Jordan Avery, id 20481234, S1234567, ref 3f2c1a9e-8b7d-4c6e-9f00-1234567890ab.");
    expect(r.text).not.toMatch(/maria\.lopez|district\.k12/);
    expect(r.text).toContain("[email]");
    expect(r.text).not.toMatch(/555-0142|555-0199/);
    expect(r.text).toContain("[phone]");
    expect(r.text).not.toContain("Bellflower");
    expect(r.text).toContain("[address]");
    expect(r.text).not.toMatch(/Jordan|Avery/);
    expect(r.text).toMatch(/my name is \[name\]/i);
    expect(r.text).not.toMatch(/20481234|S1234567|3f2c1a9e/);
    expect(r.removed).toBeGreaterThanOrEqual(8);
  });

  it("removes known people, including a first or last name on its own, in any case", () => {
    const r = scrub("Maria Lopez wrote the plan. Ask maria, or LOPEZ, before Friday.", { people: ["Maria Lopez"] });
    expect(r.text).toBe("[name] wrote the plan. Ask [name], or [name], before Friday.");
    expect(mentionsAny("Ask Maria about it", { people: ["Maria Lopez"] })).toBe(true);
    expect(mentionsAny("Ask the teacher about it", { people: ["Maria Lopez"] })).toBe(false);
  });

  it("matches places whole only, and never removes common words like High or School", () => {
    const r = scrub("Lincoln High School has a high school science fair. Lincoln was a president. Our district is unified.", { places: ["Lincoln High School"], people: ["Dana High"] });
    expect(r.text).toBe("[name] has a high school science fair. Lincoln was a president. Our district is unified.");
    const s = scrub("High tide. Dana said the School is open.", { people: ["Dana High", "Mr School"] });
    expect(s.text).toBe("High tide. [name] said the School is open.");
  });

  it("ignores names shorter than 3 characters and leaves ordinary text alone", () => {
    const r = scrub("An ion is an atom with a charge.", { people: ["Al An"] });
    expect(r.text).toBe("An ion is an atom with a charge.");
    expect(r.removed).toBe(0);
  });

  it("matches names with accents or a trailing dot, and leaves generic name words alone", () => {
    const known = { people: ["Maya R.", "José Núñez", "Teacher 3"] };
    expect(scrub("Maya R. and José asked Núñez.", known).text).toBe("[name]. and [name] asked [name].");
    expect(scrub("The teacher said the period ends at 3.", known).removed).toBe(0);
  });
});

// ================================================================= policy

describe("policy matrix", () => {
  it("a student can never reach any integrator capability, even flagged as an org admin", () => {
    for (const cap of ALL_CAPS.filter((c) => c.startsWith("integrator."))) {
      expect(allowed("student", cap), cap).toBe(false);
      expect(actorCan({ type: "student", key: "l:x", orgId: null, isOrgAdmin: true }, cap), cap).toBe(false);
    }
  });

  it("a guest can only read questions", () => {
    expect(ALL_CAPS.filter((c) => allowed("guest", c))).toEqual(["questions.read"]);
  });

  it("a teacher who is their school's admin also gets the read-only schedules view; other teachers don't", () => {
    const t: Actor = { type: "teacher", key: "t:1", orgId: "o" };
    expect(actorCan(t, "integrator.schedules.read")).toBe(false);
    expect(actorCan({ ...t, isOrgAdmin: true }, "integrator.schedules.read")).toBe(true);
    expect(actorCan({ ...t, isOrgAdmin: true }, "integrator.catalog.edit")).toBe(false);
    expect(actorCan({ ...t, isOrgAdmin: true }, "ai.admin")).toBe(false);
  });

  it("only staff edit the catalog or run the admin switches; everyone reads questions", () => {
    for (const type of TYPES) {
      expect(allowed(type, "integrator.catalog.edit"), type).toBe(type === "staff");
      expect(allowed(type, "ai.admin"), type).toBe(type === "staff");
      expect(allowed(type, "questions.read"), type).toBe(true);
    }
    expect(questionAudience("school_admin")).toBe("admin");
    expect(questionAudience("student")).toBe("student");
  });
});

// ================================================================= config gates

describe("config gates", () => {
  it("no key: the role runs the local stand-in, and the status says why without any key", () => {
    expect(roleConfig("lookup")).toBeNull();
    expect(liveBlocker("lookup")).toMatch(/CURIE_KEY_LOOKUP is not set/);
    const st = roleStatus().find((r) => r.role === "lookup")!;
    expect(st).toMatchObject({ mode: "local", keySet: false });
  });

  it("key and model set outside production: live, and roleStatus says only 'set'", () => {
    liveGemini();
    const cfg = roleConfig("lookup");
    expect(cfg).toMatchObject({ provider: "gemini", model: "gemini-2.5-flash", keyVar: "CURIE_KEY_LOOKUP" });
    const st = roleStatus().find((r) => r.role === "lookup")!;
    expect(st).toMatchObject({ mode: "live", keySet: true });
    expect(JSON.stringify(roleStatus())).not.toContain(GEMINI_KEY);
    expect(JSON.stringify(roleStatus())).not.toContain(GEMINI_KEY.slice(0, 8));
  });

  it("production Gemini needs Google's under-18 clearance on file", () => {
    liveGemini();
    process.env.VERCEL_ENV = "production";
    expect(roleConfig("lookup")).toBeNull();
    expect(liveBlocker("lookup")).toMatch(/under-18/);
    process.env.CURIE_GOOGLE_AGE_CLEARANCE = "yes";
    expect(roleConfig("lookup")).toBeNull();
    process.env.CURIE_GOOGLE_AGE_CLEARANCE = "on_file";
    expect(roleConfig("lookup")).not.toBeNull();
  });

  it("a preview model never runs in production, even with clearance", () => {
    liveGemini();
    Object.assign(process.env, { VERCEL_ENV: "production", CURIE_GOOGLE_AGE_CLEARANCE: "on_file", CURIE_MODEL_LOOKUP: "gemini-2.5-flash-preview-05-20" });
    expect(roleConfig("lookup")).toBeNull();
    expect(liveBlocker("lookup")).toMatch(/preview/);
    process.env.CURIE_MODEL_LOOKUP = "gemini-2.0-flash-exp";
    expect(roleConfig("lookup")).toBeNull();
    delete process.env.VERCEL_ENV;
    expect(roleConfig("lookup")).not.toBeNull(); // fine for development
  });

  it("NVIDIA in production needs a valid production route", () => {
    liveNvidia();
    process.env.VERCEL_ENV = "production";
    expect(roleConfig("tutor")).toBeNull();
    process.env.CURIE_NVIDIA_ROUTE = "build_nvidia_com";
    expect(roleConfig("tutor")).toBeNull();
    process.env.CURIE_NVIDIA_ROUTE = "self_hosted";
    expect(roleConfig("tutor")).not.toBeNull();
    delete process.env.VERCEL_ENV;
    process.env.REQUIRE_CLOUD = "1";
    delete process.env.CURIE_NVIDIA_ROUTE;
    expect(roleConfig("tutor")).toBeNull();
  });

  it("CURIE_ROLES_DISABLED switches roles off by environment", async () => {
    await freshDb();
    process.env.CURIE_ROLES_DISABLED = "Tutor, questions";
    expect([...envDisabledRoles()].sort()).toEqual(["questions", "tutor"]);
    expect(roleStatus().find((r) => r.role === "tutor")!.mode).toBe("off");
    expect(await roleEnabled("tutor")).toBe(false);
    expect(await roleEnabled("lookup")).toBe(true);
    process.env.CURIE_ROLES_DISABLED = "all";
    expect(envDisabledRoles().size).toBe(4);
    await expectCurieError(authorize({ type: "staff", key: "s:1", orgId: null }, "integrator.lesson", "lookup"), "off");
  });
});

// ================================================================= gateway authorize

describe("gateway authorize", () => {
  beforeEach(async () => {
    await freshDb();
  });

  it("a student calling an Integrator capability gets 403 forbidden", async () => {
    const student: Actor = { type: "student", key: "l:abc", orgId: null, classId: "c" };
    for (const cap of ["integrator.lesson", "integrator.yearplan", "integrator.schedules.read"] as const) {
      const e = await authorize(student, cap, cap === "integrator.yearplan" ? "planner" : "lookup").catch((x: unknown) => x);
      expect(e).toBeInstanceOf(CurieError);
      const res = curieErrorResponse(e);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: "forbidden" });
    }
    await expectCurieError(authorize({ type: "guest", key: "guest", orgId: null }, "tutor.chat", "tutor"), "forbidden");
  });

  it("a teacher passes when nothing blocks them", async () => {
    const { actor } = await teacherActor();
    await expect(authorize(actor, "integrator.lesson", "lookup")).resolves.toBeUndefined();
  });

  it("the Studio kill switch row stops a role (503), and no row means on", async () => {
    const { actor } = await teacherActor();
    const d = await db();
    await d.insert(curieAiSwitches).values({ role: "lookup", enabled: false, reason: "test" });
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "off");
    expect(curieErrorResponse(new CurieError("off", "x")).status).toBe(503);
    await expect(authorize(actor, "integrator.yearplan", "planner")).resolves.toBeUndefined();
  });

  it("a school, or its district, turning AI off blocks the school's accounts", async () => {
    const { actor, orgId } = await teacherActor();
    const d = await db();
    await d.insert(curieAiOrgSettings).values({ orgId, aiEnabled: false });
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "org_off");
    await d.update(curieAiOrgSettings).set({ aiEnabled: true }).where(eq(curieAiOrgSettings.orgId, orgId));
    expect(await orgAiEnabled(orgId)).toBe(true);
    const [district] = await d.insert(organizations).values({ name: "Test Unified", type: "district", joinCode: "DIST01" }).returning();
    await d.update(organizations).set({ parentId: district.id }).where(eq(organizations.id, orgId));
    await d.insert(curieAiOrgSettings).values({ orgId: district.id, aiEnabled: false });
    expect(await orgAiEnabled(orgId)).toBe(false);
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "org_off");
  });

  it("enforces the teacher daily cap per role", async () => {
    process.env.CURIE_TEACHER_DAILY_LOOKUP = "2";
    const { actor } = await teacherActor();
    await recordLocal("lookup", actor);
    await authorize(actor, "integrator.lesson", "lookup");
    await recordLocal("lookup", actor);
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "quota");
    expect(curieErrorResponse(new CurieError("quota", "x")).status).toBe(429);
    // Another role keeps its own cap; yesterday's calls don't count.
    await expect(authorize(actor, "integrator.yearplan", "planner")).resolves.toBeUndefined();
    await expect(authorize(actor, "integrator.lesson", "lookup", new Date(Date.now() + 86400_000))).resolves.toBeUndefined();
  });

  it("enforces the school's monthly cap across all of its accounts", async () => {
    process.env.CURIE_SCHOOL_MONTHLY_CAP = "3";
    const { actor, orgId } = await teacherActor();
    const learner: Actor = { type: "student", key: "l:hmac", orgId, classId: "c" };
    for (let i = 0; i < 3; i++) await recordLocal("tutor", learner);
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "quota");
    const other = await teacherActor();
    await expect(authorize(other.actor, "integrator.lesson", "lookup")).resolves.toBeUndefined();
  });

  it("a cache-only read (no role) checks the capability alone", async () => {
    await expect(authorize({ type: "guest", key: "guest", orgId: null }, "questions.read")).resolves.toBeUndefined();
  });
});

// ================================================================= providers through the gateway

type Captured = { url: string; headers: Record<string, string>; body: string };
function fakeTransport(reply: { status?: number; body: unknown }) {
  const calls: Captured[] = [];
  setTransportForTests(async (url, init) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: String(init.body) });
    return new Response(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "Content-Type": "application/json" } });
  });
  return calls;
}

const GEMINI_OK = { candidates: [{ content: { parts: [{ text: "CHEM-001 fits." }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 } };
const known = { people: ["Maria Lopez", "Jordan Avery"], places: ["Lincoln High School"] };

describe("callGemini / callNvidia", () => {
  beforeEach(async () => {
    await freshDb();
  });

  it("returns null without a live configuration, and never touches the network", async () => {
    const calls = fakeTransport({ body: GEMINI_OK });
    const { actor } = await teacherActor();
    expect(await callGemini("lookup", actor, { system: "s", contents: [{ role: "user", parts: [{ text: "hi" }] }] })).toBeNull();
    expect(await callNvidia("tutor", actor, { messages: [{ role: "user", content: "hi" }] })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("Gemini: scrubs every outgoing text, sends the key only in the header, and meters tokens", async () => {
    liveGemini();
    const calls = fakeTransport({ body: GEMINI_OK });
    const { actor, orgId } = await teacherActor();
    const r = await callGemini(
      "lookup",
      actor,
      { system: "You help Maria Lopez at Lincoln High School.", contents: [{ role: "user", parts: [{ text: "Email maria.lopez@lincoln.edu: Jordan needs a kit for rates of reaction. My name is Maria." }] }] },
      known,
    );
    expect(r?.text).toBe("CHEM-001 fits.");
    expect(calls).toHaveLength(1);
    const [c] = calls;
    expect(c.headers["x-goog-api-key"]).toBe(GEMINI_KEY);
    expect(c.url).not.toContain(GEMINI_KEY);
    expect(c.body).not.toContain(GEMINI_KEY);
    for (const s of ["maria", "Maria", "Lopez", "Jordan", "Lincoln", "@"]) expect(c.body, s).not.toContain(s);
    expect(c.body).toContain("rates of reaction");
    const d = await db();
    const rows = await d.select().from(curieAiCalls).where(eq(curieAiCalls.actorKey, actor.key));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: "lookup", provider: "gemini", model: "gemini-2.5-flash", keyName: "CURIE_KEY_LOOKUP", accountType: "teacher", orgId, mode: "live", ok: true, inputTokens: 120, outputTokens: 30 });
    expect(JSON.stringify(rows[0])).not.toContain(GEMINI_KEY);
    const usage = await usageSince(new Date(Date.now() - 60_000));
    expect(usage.find((u) => u.role === "lookup")).toMatchObject({ calls: 1, failed: 0, inputTokens: 120, outputTokens: 30 });
  });

  it("Gemini: refuses inline file parts (they can't be scanned for names)", async () => {
    liveGemini();
    const calls = fakeTransport({ body: GEMINI_OK });
    const { actor } = await teacherActor();
    await expectCurieError(callGemini("lookup", actor, { system: "s", contents: [{ role: "user", parts: [{ text: "plan" }, { inlineData: { mimeType: "application/pdf", data: "JVBERi0=" } }] }] }), "forbidden");
    expect(calls).toHaveLength(0);
  });

  it("a provider error never carries the key, in the thrown error or the metering row", async () => {
    liveGemini();
    fakeTransport({ status: 400, body: { error: { message: `API key ${GEMINI_KEY} is not valid` } } });
    const { actor } = await teacherActor();
    const e = await callGemini("lookup", actor, { system: "s", contents: [{ role: "user", parts: [{ text: "hi" }] }] }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CurieError);
    expect((e as CurieError).code).toBe("provider");
    expect((e as CurieError).message).not.toContain(GEMINI_KEY);
    const res = curieErrorResponse(e);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain(GEMINI_KEY);
    const d = await db();
    const [row] = await d.select().from(curieAiCalls).where(eq(curieAiCalls.actorKey, actor.key));
    expect(row).toMatchObject({ ok: false, mode: "live" });
    expect(row.error ?? "").not.toContain(GEMINI_KEY);

    liveNvidia();
    setTransportForTests(async () => {
      throw new Error(`connect failed with Bearer ${NVIDIA_KEY}`);
    });
    const n = await callNvidia("tutor", actor, { messages: [{ role: "user", content: "hi" }] }).catch((x: unknown) => x);
    expect((n as CurieError).code).toBe("provider");
    expect((n as CurieError).message).not.toContain(NVIDIA_KEY);
  });

  it("NVIDIA: scrubs messages, sends the key only as the Bearer header, strips <think>, meters tokens", async () => {
    liveNvidia();
    const calls = fakeTransport({ body: { choices: [{ message: { content: "<think>The student is Jordan; give the answer?</think>What do you see in Beaker C?" }, finish_reason: "stop" }], usage: { prompt_tokens: 80, completion_tokens: 12 } } });
    const learner: Actor = { type: "student", key: "l:hmac-1", orgId: null, classId: "c" };
    const r = await callNvidia("tutor", learner, { messages: [{ role: "system", content: "Coach a learner." }, { role: "user", content: "hi I'm in Maria Lopez's class, call me at 562-555-0142" }], user: "anon-123" }, known);
    expect(r?.text).toBe("What do you see in Beaker C?");
    const [c] = calls;
    expect(c.url).toMatch(/\/chat\/completions$/);
    expect(c.headers.Authorization).toBe(`Bearer ${NVIDIA_KEY}`);
    expect(c.body).not.toContain(NVIDIA_KEY);
    for (const s of ["Maria", "Lopez", "555-0142"]) expect(c.body, s).not.toContain(s);
    expect(JSON.parse(c.body).user).toBe("anon-123");
    const d = await db();
    const [row] = await d.select().from(curieAiCalls).where(eq(curieAiCalls.actorKey, learner.key));
    expect(row).toMatchObject({ role: "tutor", provider: "nvidia", keyName: "CURIE_KEY_TUTOR", accountType: "student", inputTokens: 80, outputTokens: 12, ok: true });
  });

  it("stripThinking removes reasoning blocks, closed or left open at the start", () => {
    expect(stripThinking("<think>a\nb</think> Answer")).toBe("Answer");
    expect(stripThinking("<THINK>x</THINK>One <think>y</think>two")).toBe("One two");
    expect(stripThinking("reasoning with no opening tag</think>\nFinal")).toBe("Final");
    expect(stripThinking("Plain reply")).toBe("Plain reply");
    // A reply cut off mid-thought must not leak the reasoning.
    expect(stripThinking("Try the copper. <think>the answer key says")).toBe("Try the copper.");
  });
});

// ================================================================= catalog

describe("catalog", () => {
  beforeEach(async () => {
    await freshDb();
  });

  async function addKits() {
    const d = await db();
    await d.insert(curieKitCatalog).values([
      { kitId: "TEST-001", name: "Reaction Rates Kit", summary: "Vary temperature and concentration.", subject: "Chemistry", ngssPe: ["HS-PS1-5"], topics: ["rate", "temperature"], keywords: ["catalysts"], classPeriods: 2 },
      { kitId: "TEST-002", name: "Old Rates Kit", subject: "Chemistry", ngssPe: ["HS-PS1-5"], topics: ["rate"], classPeriods: 1, status: "retired" },
      { kitId: "TEST-003", name: "Long Rates Kit", subject: "Chemistry", ngssPe: ["HS-PS1-5"], classPeriods: 5 },
    ]);
  }

  it("searchKits returns active matches only, best first, filtered by periods and subject", async () => {
    await addKits();
    const byPe = await searchKits({ ngss_pe: "hs-ps1-5" });
    expect(byPe.map((k) => k.kitId)).toEqual(["TEST-001", "TEST-003"]);
    expect((await searchKits({ ngss_pe: ["HS-PS1-5"], class_periods: 2 })).map((k) => k.kitId)).toEqual(["TEST-001"]);
    expect(await searchKits({ ngss_pe: ["HS-PS1-5"], subject: "Biology" })).toEqual([]);
    expect((await searchKits({ topics: ["temperature"] })).map((k) => k.kitId)).toEqual(["TEST-001"]);
    expect((await searchKits({ topics: ["catalysts"] })).map((k) => k.kitId)).toEqual(["CHEM-001", "TEST-001"]); // the seeded Luminol kit too
    expect(await searchKits({ topics: ["photosynthesis"] })).toEqual([]);
  });

  it("getKit and validKitIds accept only active kit_ids", async () => {
    await addKits();
    expect((await getKit(" test-001 "))?.name).toBe("Reaction Rates Kit");
    expect(await getKit("TEST-002")).toBeNull();
    expect(await getKit("CHEM-999")).toBeNull();
    expect([...(await validKitIds(["test-001", "TEST-002", "NOPE-999", null, undefined, "TEST-001"]))]).toEqual(["TEST-001"]);
    expect((await validKitIds([])).size).toBe(0);
  });

  it("ownedKitIds: an active kit entitlement on the linked platform kit, for that school only", async () => {
    const d = await db();
    const { orgId } = await teacherActor();
    const other = await teacherActor();
    const [lum] = await d.select().from(kits).where(eq(kits.slug, "luminol"));
    expect(await ownedKitIds(orgId)).toEqual(new Set());
    expect(await ownedKitIds(null)).toEqual(new Set());
    const [ent] = await d.insert(entitlements).values({ orgId, kind: "kit", kitId: lum.id, source: "manual", sourceRef: `t-${orgId}` }).returning();
    expect(await ownedKitIds(orgId)).toEqual(new Set(["CHEM-001"]));
    expect(await ownedKitIds(other.orgId)).toEqual(new Set());
    await d.update(entitlements).set({ endsAt: new Date(Date.now() - 1000) }).where(eq(entitlements.id, ent.id));
    expect(await ownedKitIds(orgId)).toEqual(new Set());
    await d.update(entitlements).set({ endsAt: null, revokedAt: new Date() }).where(eq(entitlements.id, ent.id));
    expect(await ownedKitIds(orgId)).toEqual(new Set());
  });
});

// ================================================================= seed

describe("catalog seed", () => {
  it("seeds every kit line once, from repo facts, linked to its platform kit, and never overwrites staff edits", async () => {
    const d = await freshDb();
    const rows = await d.select().from(curieKitCatalog);
    expect(rows.map((r) => r.kitId).sort()).toEqual(["CHEM-001", "ENGR-001", "PHYS-001"]);
    const lum = rows.find((r) => r.kitId === "CHEM-001")!;
    const [lumKit] = await d.select().from(kits).where(eq(kits.slug, "luminol"));
    expect(lum).toMatchObject({ kitRef: lumKit.id, subject: "Chemistry", status: "active", ngssPe: ["MS-PS1-2"] });
    expect(lum.safetyNotes).toMatch(/hydrogen peroxide/);
    expect(rows.filter((r) => r.kitId !== "CHEM-001").every((r) => r.status === "draft")).toBe(true);
    for (const r of rows) expect(validateCatalog({ ...r }, { knownIds: new Set(rows.map((x) => x.kitId)), platformKitIds: new Set([r.kitRef!]) }).ok, r.kitId).toBe(true);
    // Keywords must survive the editor's comma-separated round trip.
    for (const r of catalogSeedRows()) for (const k of r.keywords ?? []) expect(k, r.kitId).not.toContain(",");

    await d.update(curieKitCatalog).set({ leadTimeDays: 21 }).where(eq(curieKitCatalog.kitId, "CHEM-001"));
    await ensureCurieCatalog(d);
    const again = await d.select().from(curieKitCatalog);
    expect(again).toHaveLength(3);
    expect(again.find((r) => r.kitId === "CHEM-001")!.leadTimeDays).toBe(21);
  });
});

// ================================================================= catalog admin (Studio)

describe("catalog admin", () => {
  beforeEach(async () => {
    await freshDb();
  });

  const base = { kitId: "chem-014", name: "Reaction Rates Kit", subject: "Chemistry", ngssPe: "HS-PS1-5, hs-ps1-4", topics: "rate, temperature", classPeriods: "2", leadTimeDays: "10" };

  it("creates a kit, uppercasing the kit_id and parsing lists, and audit-logs it", async () => {
    const r = await createCatalogKit(studio("product"), { ...base, prerequisites: "chem-001", onlineLabUrl: "https://materials.curiocrate.org/labs/x" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ kitId: "CHEM-014", ngssPe: ["HS-PS1-5", "HS-PS1-4"], topics: ["rate", "temperature"], prerequisites: ["CHEM-001"], classPeriods: 2, groupSize: null, status: "active", updatedBy: "product@studio.test" });
    expect((await getKit("CHEM-014"))?.name).toBe("Reaction Rates Kit");
    const d = await db();
    const [a] = await d.select().from(auditLog).where(and(eq(auditLog.action, "curie_catalog.create"), eq(auditLog.targetId, "CHEM-014")));
    expect(a).toMatchObject({ targetType: "curie_kit", actorEmail: "product@studio.test" });
    expect((await createCatalogKit(studio(), base)).ok).toBe(false); // duplicate
  });

  it("validates kit_id, required fields, whole numbers, prerequisites and https links", async () => {
    const bad = async (patch: Record<string, unknown>, field: string) => {
      const r = await createCatalogKit(studio(), { ...base, ...patch });
      expect(r.ok, JSON.stringify(patch)).toBe(false);
      if (!r.ok) expect(r.field, JSON.stringify(patch)).toBe(field);
    };
    await bad({ kitId: "CHEMISTRY-1" }, "kitId");
    await bad({ kitId: "C-014" }, "kitId");
    await bad({ kitId: "CHEM-14" }, "kitId");
    await bad({ name: "  " }, "name");
    await bad({ subject: "" }, "subject");
    await bad({ classPeriods: "-1" }, "classPeriods");
    await bad({ classPeriods: "1.5" }, "classPeriods");
    await bad({ leadTimeDays: "" }, "leadTimeDays");
    await bad({ groupSize: "four" }, "groupSize");
    await bad({ unitsPerKit: -2 }, "unitsPerKit");
    await bad({ prerequisites: "CHEM-014" }, "prerequisites"); // itself
    await bad({ prerequisites: "CHEM-999" }, "prerequisites"); // not in the catalog
    await bad({ onlineLabUrl: "http://example.com/lab" }, "onlineLabUrl");
    await bad({ teacherGuideUrl: "javascript:alert(1)" }, "teacherGuideUrl");
    await bad({ teacherGuideUrl: "not a url" }, "teacherGuideUrl");
    await bad({ ngssPe: "rates" }, "ngssPe");
    await bad({ status: "deleted" }, "status");
    await bad({ kitRef: "00000000-0000-4000-8000-000000000000" }, "kitRef");
    expect((await createCatalogKit(studio(), { ...base, groupSize: "0", unitsPerKit: 8 })).ok).toBe(true);
  });

  it("only roles with the kits permission edit the catalog", async () => {
    expect((await createCatalogKit(studio("viewer"), base)).ok).toBe(false);
    expect((await createCatalogKit(studio("head_curriculum"), base)).ok).toBe(false);
  });

  it("updates only the given fields, keeps kit_id fixed, and retires without deleting", async () => {
    await createCatalogKit(studio(), base);
    const u = await updateCatalogKit(studio(), "chem-014", { leadTimeDays: 21, safetyLevel: "Goggles required" });
    expect(u.ok && u.value).toMatchObject({ leadTimeDays: 21, safetyLevel: "Goggles required", name: "Reaction Rates Kit", ngssPe: ["HS-PS1-5", "HS-PS1-4"] });
    expect((await updateCatalogKit(studio(), "CHEM-014", { kitId: "CHEM-015" })).ok).toBe(false);
    const missing = await updateCatalogKit(studio(), "CHEM-404", { name: "x" });
    expect(!missing.ok && missing.notFound).toBe(true);
    const r = await retireCatalogKit(studio(), "CHEM-014");
    expect(r.ok && r.value.status).toBe("retired");
    expect(await getKit("CHEM-014")).toBeNull();
    const d = await db();
    expect(await d.select().from(curieKitCatalog).where(eq(curieKitCatalog.kitId, "CHEM-014"))).toHaveLength(1);
    const actions = (await d.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.targetId, "CHEM-014"))).map((a) => a.action).sort();
    expect(actions).toEqual(["curie_catalog.create", "curie_catalog.retire", "curie_catalog.update"]);
  });

  it("kill switches: Admins only, a reason to switch off, audit-logged, and the gateway obeys", async () => {
    const { actor } = await teacherActor();
    expect((await setRoleSwitch(studio("product"), "lookup", false, "cost")).ok).toBe(false);
    expect((await setRoleSwitch(studio(), "lookup", false, "")).ok).toBe(false);
    expect((await setRoleSwitch(studio(), "everything", false, "why")).ok).toBe(false);
    expect((await setRoleSwitch(studio(), "lookup", false, "Key may have leaked")).ok).toBe(true);
    expect((await listSwitches()).find((s) => s.role === "lookup")).toMatchObject({ enabled: false, reason: "Key may have leaked" });
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "off");
    expect((await setRoleSwitch(studio(), "LOOKUP", true, null)).ok).toBe(true);
    await expect(authorize(actor, "integrator.lesson", "lookup")).resolves.toBeUndefined();
    const d = await db();
    const rows = await d.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.targetType, "curie_ai_role"));
    expect(rows.map((r) => r.action).sort()).toEqual(["curie_ai.switch_off", "curie_ai.switch_on"]);
  });
});

// ================================================================= org settings

describe("org settings", () => {
  beforeEach(async () => {
    await freshDb();
    session.actor = null;
    session.viewer = null;
  });

  async function viewerFor(teacherId: string): Promise<OrgAdminViewer> {
    const d = await db();
    const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
    const [org] = t.orgId ? await d.select().from(organizations).where(eq(organizations.id, t.orgId)) : [];
    return { teacher: { id: t.id, email: t.email, isOrgAdmin: t.isOrgAdmin }, org: org ?? null };
  }

  it("a school admin turns Curie.AI off and on for their school; a plain teacher can't", async () => {
    const { teacherId, orgId, actor } = await teacherActor();
    const admin = await viewerFor(teacherId);
    expect(admin.teacher.isOrgAdmin).toBe(true);
    const off = await setOrgAi(admin, false);
    expect(off.ok && off.state).toMatchObject({ orgId, scope: "school", aiEnabled: false, effective: false, canChange: true });
    await expectCurieError(authorize(actor, "integrator.lesson", "lookup"), "org_off");
    expect((await setOrgAi(admin, true)).ok).toBe(true);
    await expect(authorize(actor, "integrator.lesson", "lookup")).resolves.toBeUndefined();
    const plain = { ...admin, teacher: { ...admin.teacher, isOrgAdmin: false } };
    expect(await setOrgAi(plain, false)).toEqual({ ok: false, error: "not_admin" });
    expect((await orgAiState(plain))?.canChange).toBe(false);
    const d = await db();
    const audits = await d.select().from(auditLog).where(and(eq(auditLog.targetId, orgId), eq(auditLog.targetType, "organization")));
    expect(audits.map((a) => a.action).filter((a) => a.startsWith("curie_ai.")).sort()).toEqual(["curie_ai.org_off", "curie_ai.org_on"]);
  });

  it("a district admin's switch covers the district's schools", async () => {
    const d = await db();
    const school = await teacherActor();
    const [district] = await d.insert(organizations).values({ name: "Test Unified", type: "district", joinCode: "DIST02" }).returning();
    await d.update(organizations).set({ parentId: district.id }).where(eq(organizations.id, school.orgId));
    const districtAdmin: OrgAdminViewer = { teacher: { id: school.teacherId, email: "da@district.test", isOrgAdmin: true }, org: { id: district.id, name: district.name, type: "district", parentId: null } };
    const r = await setOrgAi(districtAdmin, false);
    expect(r.ok && r.state.scope).toBe("district");
    await expectCurieError(authorize(school.actor, "integrator.lesson", "lookup"), "org_off");
    const schoolState = await orgAiState(await viewerFor(school.teacherId));
    expect(schoolState).toMatchObject({ aiEnabled: true, districtOff: true, effective: false });
  });

  it("the route: 403 for students and cross-site posts, 400 for a bad body, 200 for the school admin", async () => {
    const { GET, POST } = await import("@/app/api/curie/org-settings/route");
    const { teacherId, orgId, actor } = await teacherActor();
    const req = (body: unknown, headers: Record<string, string> = {}) => new NextRequest("http://localhost/api/curie/org-settings", { method: "POST", body: JSON.stringify(body), headers });

    session.actor = { type: "student", key: "l:x", orgId, classId: "c" };
    expect((await GET()).status).toBe(403);
    expect((await POST(req({ enabled: false }))).status).toBe(403);

    session.actor = actor;
    session.viewer = await viewerFor(teacherId);
    expect((await POST(req({ enabled: false }, { origin: "https://evil.test" }))).status).toBe(403);
    expect((await POST(req({ enabled: "no" }))).status).toBe(400);
    const res = await POST(req({ enabled: false }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ orgId, aiEnabled: false, effective: false });
    expect(await (await GET()).json()).toMatchObject({ aiEnabled: false });
    expect(await orgAiEnabled(orgId)).toBe(false);
  });
});
