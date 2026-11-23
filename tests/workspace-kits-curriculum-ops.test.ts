import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Teacher-site reads run without a Studio cookie here (no request), so drafts must be hidden.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

import { db } from "@/db";
import { adminUsers, auditLog, chatMessages, contentItems, kitParts, kits, kitVersions } from "@/db/schema";
import { adminLogin, createAdmin, type CompanyAdmin } from "@/lib/auth/admin";
import { asRole } from "@/lib/auth/roles";
import { queryAudit } from "@/lib/audit-log";
import { saveContent } from "@/lib/cms";
import { childrenOf, getContent, kitContent } from "@/lib/content";
import { createKit } from "@/lib/kit-studio";
import { globalSearch, recentMentions } from "@/lib/ops";
import { addLink, approveGate, cutVersion, moveKit, pipelineBoard, setOnlineKit } from "@/lib/pipeline";
import { canApproveGate } from "@/lib/pipeline-shared";
import { moveLesson, saveSections } from "@/lib/review";
import { allowedMoves, compileSections } from "@/lib/review-shared";
import { parseBody } from "@/lib/cms";
import { searchStandards, standardOf } from "@/lib/ngss-hs";
import { assignTask, completeTask } from "@/lib/team/tasks";
import { addComment, listComments } from "@/lib/team/comments";
import { ensureDmChannel } from "@/lib/team/channels";
import { freshDb } from "./helpers/db";

// Phases 3-5 (kit development, curriculum development, operations).

type Who = { adminId: string; role: ReturnType<typeof asRole>; email: string; teacherId: null };
const p: Record<string, Who> = {};

async function account(username: string): Promise<Who> {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.username, username));
  return { adminId: u.id, role: asRole(u.role), email: u.username, teacherId: null };
}

beforeAll(async () => {
  await freshDb();
  expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "k1")).ok).toBe(true);
  p.admin = await account("CurioCrateAdmin");
  const add = async (key: string, role: string) => {
    const email = `${key}@curiocrate.org`;
    expect(await createAdmin({ id: p.admin.adminId, role: "admin", username: p.admin.email, name: "Admin", sessionId: "t" } as unknown as CompanyAdmin, { email, name: key, role, password: "correct horse battery staple" })).toMatchObject({ ok: true });
    p[key] = await account(email);
  };
  await add("headprod", "head_production");
  await add("headcur", "head_curriculum");
  await add("po", "product");
  await add("dir", "director_curriculum");
  await add("viewer", "viewer");
});

describe("kit pipeline and gates", () => {
  it("existing published kits start as Launched; a new kit starts at Idea and shows once on the board", async () => {
    const d = await db();
    const seeded = await d.select().from(kits);
    expect(seeded.filter((k) => k.status === "available").every((k) => k.stage === "launched")).toBe(true);
    const r = await createKit(p.po, { kind: "physical", name: "Pipeline Kit", code: "PPK", tagline: "", gradeMin: 9, gradeMax: 12 });
    expect(r.ok).toBe(true);
    const board = await pipelineBoard();
    const ids = board.flatMap((c) => c.cards.map((x) => x.kit.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(board.find((c) => c.stage === "idea")!.cards.some((c) => c.kit.name === "Pipeline Kit")).toBe(true);
  });

  it("refuses to move forward without an approval, and only an Admin approves the final gate", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.code, "PPK"));
    expect(await moveKit(p.po, k.id, "spec")).toMatchObject({ ok: false });
    expect(await approveGate(p.po, k.id)).toMatchObject({ ok: false }); // creators can't approve
    expect(await approveGate(p.headprod, k.id)).toMatchObject({ ok: true });
    expect(await moveKit(p.po, k.id, "prototype")).toMatchObject({ ok: false }); // one stage at a time
    expect(await moveKit(p.dir, k.id, "spec")).toMatchObject({ ok: false }); // no kits permission, not the owner
    expect(await moveKit(p.po, k.id, "spec")).toMatchObject({ ok: true });
    for (const s of ["prototype", "pilot", "production_ready"] as const) {
      expect(await approveGate(p.headcur, k.id)).toMatchObject({ ok: true });
      expect(await moveKit(p.po, k.id, s)).toMatchObject({ ok: true });
    }
    expect(canApproveGate("head_production", "production_ready")).toBe(false);
    expect(await approveGate(p.headprod, k.id)).toMatchObject({ ok: false });
    expect(await moveKit(p.po, k.id, "launched")).toMatchObject({ ok: false });
    expect(await approveGate(p.admin, k.id)).toMatchObject({ ok: true });
    expect(await moveKit(p.po, k.id, "launched")).toMatchObject({ ok: true });
  });

  it("moving back voids the approvals of the stages it re-enters", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.code, "PPK"));
    expect(await moveKit(p.po, k.id, "pilot")).toMatchObject({ ok: true });
    expect(await moveKit(p.po, k.id, "production_ready")).toMatchObject({ ok: false });
  });
});

describe("kit record", () => {
  it("a version freezes the bill of materials with its rolled-up cost (unpriced parts make it a minimum)", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.code, "PPK"));
    await d.insert(kitParts).values([
      { kitId: k.id, name: "Magnet", quantity: 4, unitCostCents: 125 },
      { kitId: k.id, name: "Compass", quantity: 1, unitCostCents: 300 },
      { kitId: k.id, name: "Card", quantity: 2, unitCostCents: null },
    ]);
    const r = await cutVersion(p.po, k.id, "1.1", "First BOM");
    expect(r.ok).toBe(true);
    const [v] = await d.select().from(kitVersions).where(eq(kitVersions.id, (r as { id: string }).id));
    expect(v).toMatchObject({ costCents: 800, unpriced: 1, isCurrent: true });
    expect(v.bom).toHaveLength(3);
    await d.update(kitParts).set({ unitCostCents: 999 }).where(eq(kitParts.kitId, k.id));
    const [again] = await d.select().from(kitVersions).where(eq(kitVersions.id, v.id));
    expect(again.costCents).toBe(800); // snapshot doesn't follow later price changes
    expect(await cutVersion(p.po, k.id, "1.1", "dup")).toMatchObject({ ok: false });
    expect(await cutVersion(p.dir, k.id, "1.2", "")).toMatchObject({ ok: false });
    expect((await d.select().from(kitVersions).where(eq(kitVersions.kitId, k.id))).filter((x) => x.isCurrent)).toHaveLength(1);
  });

  it("links a physical kit to an online kit only, and accepts https links and assets only", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.code, "PPK"));
    const online = await createKit(p.po, { kind: "online", name: "Pipeline Online", code: "PPO", tagline: "", gradeMin: 9, gradeMax: 12 });
    expect(await setOnlineKit(p.po, k.id, k.id)).toMatchObject({ ok: false });
    expect(await setOnlineKit(p.po, k.id, (online as { id: string }).id)).toMatchObject({ ok: true });
    expect(await addLink(p.po, "kit", k.id, { url: "javascript:alert(1)" })).toMatchObject({ ok: false });
    expect(await addLink(p.po, "kit", k.id, { url: "http://example.com" })).toMatchObject({ ok: false });
    expect(await addLink(p.po, "kit", k.id, { url: "https://docs.google.com/document/d/abc/edit", title: "Spec doc" })).toMatchObject({ ok: true });
    expect(await addLink(p.viewer, "kit", k.id, { url: "https://docs.google.com/x" })).toMatchObject({ ok: false });
  });

  it("the discussion takes posts from anyone, viewers included", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.code, "PPK"));
    expect(await addComment(p.viewer, "kit", k.id, "Looks good")).toMatchObject({ ok: true });
    expect(await addComment(p.po, "kit", k.id, "  ")).toMatchObject({ ok: false });
    expect((await listComments("kit", k.id)).map((c) => c.body)).toEqual(["Looks good"]);
  });
});

describe("tasks with dependencies", () => {
  it("can't be done while a to-do it waits for is open", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.code, "PPK"));
    const due = new Date(Date.now() + 3 * 86400_000);
    const a = await assignTask(p.headprod, { title: "Order magnets", notes: "", assigneeId: p.po.adminId, dueAt: due, kitId: k.id });
    expect(a.ok).toBe(true);
    const b = await assignTask(p.headprod, { title: "Assemble pilot boxes", notes: "", assigneeId: p.po.adminId, dueAt: due, kitId: k.id, dependsOn: [(a as { id: string }).id] });
    expect(b.ok).toBe(true);
    expect(await completeTask(p.po, (b as { id: string }).id)).toMatchObject({ ok: false });
    expect(await completeTask(p.po, (a as { id: string }).id)).toMatchObject({ ok: true });
    expect(await completeTask(p.po, (b as { id: string }).id)).toMatchObject({ ok: true });
    expect(await assignTask(p.headprod, { title: "Bad window", notes: "", assigneeId: p.po.adminId, dueAt: due, startAt: new Date(due.getTime() + 86400_000) })).toMatchObject({ ok: false });
  });
});

describe("curriculum review", () => {
  it("compiles sections into the site's lesson blocks, with teacher notes as a teacher callout", () => {
    const blocks = compileSections({ objectives: "- Explain poles\n- Predict attraction", materials: "Magnet\nCompass", procedure: "1. Hold\n2. Release", assessment: "Exit ticket", teacherNotes: "Watch for pinched fingers", extra: "## Background\nMagnets are old." }, parseBody);
    expect(blocks[0]).toEqual({ type: "h", text: "Objectives" });
    expect(blocks[1]).toEqual({ type: "list", items: ["Explain poles", "Predict attraction"] });
    expect(blocks).toContainEqual({ type: "materials", items: ["Magnet", "Compass"] });
    expect(blocks).toContainEqual({ type: "steps", items: ["Hold", "Release"] });
    expect(blocks).toContainEqual({ type: "callout", tone: "teacher", title: "Teacher notes", text: "Watch for pinched fingers" });
    expect(blocks).toContainEqual({ type: "h", text: "Background" });
  });

  it("new lessons are drafts hidden from teachers until reviewed and published, and the submitter can't approve", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).where(eq(kits.status, "available")).limit(1);
    const lesson = await saveContent(p.dir, null, { kitId: k.id, parentId: null, type: "instructions", title: "Review me", summary: "", requiredTier: "kit_owner", section: null, minutes: null, ngss: [], bodyText: "Hello", captionsText: "", labSlug: null });
    const handout = await saveContent(p.dir, null, { kitId: k.id, parentId: lesson.id, type: "pdf", title: "Inside it", summary: "", requiredTier: "kit_owner", section: null, minutes: null, ngss: [], bodyText: "", captionsText: "", labSlug: null });
    expect(lesson.state).toBe("draft");
    expect(handout.state).toBe("published");
    expect(await getContent(lesson.slug)).toBeNull();
    expect(await childrenOf(lesson.id)).toEqual([]);
    expect((await kitContent(k.id)).some((c) => c.id === lesson.id || c.id === handout.id)).toBe(false);

    expect(await saveSections(p.dir, lesson.id, { objectives: "Explain poles", teacherNotes: "Only for you" })).toMatchObject({ ok: true });
    expect(await moveLesson(p.dir, lesson.id, "published")).toMatchObject({ ok: false });
    expect(await moveLesson(p.dir, lesson.id, "review")).toMatchObject({ ok: true });
    expect(await moveLesson(p.dir, lesson.id, "approved")).toMatchObject({ ok: false });
    expect(await moveLesson(p.headcur, lesson.id, "review")).toMatchObject({ ok: false });
    // A head who sent it for review can't approve it either.
    expect(allowedMoves("review", "head_curriculum", true)).not.toContain("approved");
    expect(await moveLesson(p.headcur, lesson.id, "approved")).toMatchObject({ ok: true });
    expect(await getContent(lesson.slug)).toBeNull(); // approved is still not live
    expect(await moveLesson(p.headcur, lesson.id, "published", { tier: "free" })).toMatchObject({ ok: true });
    const live = await getContent(lesson.slug);
    expect(live).toMatchObject({ state: "published", requiredTier: "free" });
    expect(live!.body).toContainEqual({ type: "callout", tone: "teacher", title: "Teacher notes", text: "Only for you" });
    expect((await childrenOf(lesson.id)).map((c) => c.id)).toEqual([handout.id]);
    const [child] = await d.select().from(contentItems).where(eq(contentItems.id, handout.id));
    expect(child.requiredTier).toBe("free");
  });

  it("bundles the NGSS high-school list for search", () => {
    expect(standardOf("hs-ps2-5")?.code).toBe("HS-PS2-5");
    expect(searchStandards("magnetic").map((s) => s.code)).toContain("HS-PS2-5");
    expect(searchStandards("", "ETS")).toHaveLength(4);
  });
});

describe("operations", () => {
  it("global search finds kits, lessons and to-dos, and never shows chat from conversations you can't read", async () => {
    const d = await db();
    await ensureDmChannel(p.admin.adminId, p.po.adminId);
    await d.insert(chatMessages).values([
      { channel: "all", senderId: p.admin.adminId, body: "zebrafish kickoff for @dir" },
      { channel: `dm:${[p.admin.adminId, p.po.adminId].sort().join(":")}`, senderId: p.admin.adminId, body: "zebrafish secret" },
    ]);
    const asDir = await globalSearch(p.dir, "zebrafish");
    expect(asDir.filter((h) => h.type === "message").map((h) => h.title)).toEqual(["zebrafish kickoff for @dir"]);
    const asPo = await globalSearch(p.po, "zebrafish");
    expect(asPo.filter((h) => h.type === "message")).toHaveLength(2);
    expect((await globalSearch(p.po, "Pipeline")).some((h) => h.type === "kit")).toBe(true);
    expect((await globalSearch(p.po, "magnets")).some((h) => h.type === "task")).toBe(true);
    expect((await recentMentions(p.dir)).map((m) => m.body)).toContain("zebrafish kickoff for @dir");
  });

  it("Studio actions are audited with the account id and can be filtered by person", async () => {
    const d = await db();
    const rows = await d.select().from(auditLog).where(eq(auditLog.action, "kit.gate_approve"));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => !!r.actorAdminId)).toBe(true);
    const adminOnly = await queryAudit({ actor: p.admin.adminId, action: "kit" });
    expect(adminOnly.rows.length).toBeGreaterThan(0);
    expect(adminOnly.rows.every((r) => r.a.actorAdminId === p.admin.adminId || r.a.actorEmail === p.admin.email)).toBe(true);
  });
});
