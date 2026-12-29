import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { classAssignments, curieTeacherMessages, programs, schoolCartLines } from "@/db/schema";
import { classRoster, createClass, joinClass } from "@/lib/classes";
import { addSchoolToProgram } from "@/lib/pilot";
import { curieTurn, isHazard, purgeTeacherChats, type CurieEvent } from "@/lib/curie-teacher/agent";
import { findDate } from "@/lib/curie-teacher/local";
import { runCard, runTool, newTurn, type Card } from "@/lib/curie-teacher/tools";
import { freshDb } from "./helpers/db";
import { content, makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));
const admin = { adminId: null, email: "staff@curiocrate.test" };

async function setup() {
  const d = await db();
  const t = await makeTeacher();
  const [p] = await d.select().from(programs);
  await addSchoolToProgram(admin, p.id, t.orgId!);
  const c1 = await createClass(t.id, t.orgId!, "Period 1");
  const c2 = await createClass(t.id, t.orgId!, "Period 2");
  for (let i = 0; i < 25; i++) await joinClass(c1.classCode);
  const me = { teacherId: t.id, orgId: t.orgId!, name: t.name, isAdmin: true, currentClassId: c1.id };
  return { t, c1, c2, me };
}

const collect = () => {
  const events: CurieEvent[] = [];
  return { events, emit: (e: CurieEvent) => events.push(e), text: () => events.filter((e) => e.t === "text").map((e) => (e as { d: string }).d).join(""), cards: () => (events.find((e) => e.t === "cards") as { cards: Card[] } | undefined)?.cards ?? [] };
};

/** A scripted stand-in for the Anthropic client: replies in order, records every request. */
function fakeClient(replies: { content: unknown[]; stop_reason: string }[]) {
  const requests: { messages: unknown[]; tools: unknown[] }[] = [];
  let i = 0;
  return {
    requests,
    client: {
      beta: {
        messages: {
          stream: (params: { messages: unknown[]; tools: unknown[] }) => {
            requests.push(JSON.parse(JSON.stringify(params)));
            const r = replies[i++];
            const handlers: Record<string, (d: string) => void> = {};
            return {
              on: (ev: string, cb: (d: string) => void) => (handlers[ev] = cb),
              finalMessage: async () => {
                for (const b of r.content as { type: string; text?: string }[]) if (b.type === "text") handlers.text?.(b.text!);
                return { content: r.content, stop_reason: r.stop_reason, usage: { input_tokens: 100, output_tokens: 20 } };
              },
            };
          },
        },
      },
    } as never,
  };
}

describe("Curie for teachers", () => {
  beforeAll(async () => {
    await freshDb();
    const d = await db();
    await d.update(programs).set({ orderOpensAt: new Date(Date.now() - 86400_000), orderClosesAt: new Date(Date.now() + 86400_000) });
  });

  it("refuses hazardous changes before any model sees them", async () => {
    expect(isHazard("make it more exciting with a bigger reaction")).toBe(true);
    expect(isHazard("can we use more peroxide so it glows brighter")).toBe(true);
    expect(isHazard("can students skip the goggles for the reading part")).toBe(true);
    expect(isHazard("I only have 40 minutes")).toBe(false);
    const { me } = await setup();
    const { client, requests } = fakeClient([]);
    const c = collect();
    await curieTurn({ me, message: "Make it more exciting with a bigger reaction" }, c.emit, { client });
    expect(requests).toHaveLength(0);
    expect(c.text()).toMatch(/can't change the chemistry/i);
    expect(c.text()).toMatch(/lab safety policy/);
  });

  it("puts code's quantity on the cart card, never the model's, and changes nothing until Confirm", async () => {
    const { me } = await setup();
    const d = await db();
    const { client, requests } = fakeClient([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "compute_materials", input: { lesson_slug: "luminol-a3-find-your-limit" } }] },
      { stop_reason: "tool_use", content: [{ type: "text", text: "You need refills. " }, { type: "tool_use", id: "t2", name: "add_to_school_cart", input: { item: "refill", lesson_slug: "luminol-a3-find-your-limit", quantity: 999 } }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Confirm below." }] },
    ]);
    const c = collect();
    await curieTurn({ me, message: "What do I need to order for all my classes?" }, c.emit, { client });
    const card = c.cards()[0] as Extract<Card, { kind: "cart" }>;
    // Period 1: 25 joined; Period 2: nobody yet, so 30 assumed. 55 runs needed, 33 pilot boxes → 22 refills.
    expect(card).toMatchObject({ kind: "cart", skuKey: "LMN-REFILL", quantity: 22, unitCents: 300, status: "pending" });
    expect(card.label).not.toMatch(/999/);
    expect(JSON.stringify(requests[2].messages)).toMatch(/your 999 was not used/);
    expect(await d.select().from(schoolCartLines).where(eq(schoolCartLines.orgId, me.orgId))).toHaveLength(0); // nothing yet
    expect(await runCard(me, card)).toMatchObject({ ok: true });
    const [line] = await d.select().from(schoolCartLines).where(eq(schoolCartLines.orgId, me.orgId));
    expect(line).toMatchObject({ quantity: 22, source: "curie" });
    // token cost is logged per message
    const [saved] = await d.select().from(curieTeacherMessages).where(and(eq(curieTeacherMessages.role, "curie"), eq(curieTeacherMessages.teacherId, me.teacherId)));
    expect(saved.inputTokens).toBeGreaterThan(0);
  });

  it("never sends student names to the model, and only counts come back from progress", async () => {
    const { me, c1 } = await setup();
    const name = (await classRoster(c1.id))[0].nickname;
    const { client, requests } = fakeClient([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "p1", name: "get_class_progress", input: { class_id: c1.id } }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Nobody has finished yet." }] },
    ]);
    await curieTurn({ me, message: `How is ${name} doing in Period 1?` }, collect().emit, { client });
    const sent = JSON.stringify(requests);
    expect(sent).not.toContain(name);
    expect(sent).toContain("[student]");
    expect(sent).not.toMatch(/nickname|displayName/);
  });

  it("only acts on the teacher's own classes; share and schedule wait for Confirm", async () => {
    const { me, c1, c2 } = await setup();
    const other = await setup();
    const turn = newTurn();
    expect((await runTool(me, turn, "share_lesson", { class_ids: [other.c1.id], lesson_slug: "luminol-a2-yes-or-no" })).isError).toBe(true);
    expect((await runTool(me, turn, "share_lesson", { class_ids: [c1.id], lesson_slug: "luminol-unit-screen" })).isError).toBe(true); // the answer key isn't a lesson to share
    await runTool(me, turn, "schedule_lesson", { class_ids: [c1.id, c2.id], lesson_slug: "luminol-a2-yes-or-no", date: "2027-03-09" });
    expect(turn.cards[0]).toMatchObject({ kind: "schedule", date: "2027-03-09", classIds: [c1.id, c2.id] });
    expect(turn.cards[0].label).toMatch(/Period 1, Period 2 on Tue, Mar 9/);
    expect((await runTool(me, turn, "schedule_lesson", { class_ids: [c1.id], lesson_slug: "luminol-a2-yes-or-no", date: "next week" })).isError).toBe(true);
    await runTool(me, turn, "share_lesson", { class_ids: [c1.id], lesson_slug: "luminol-a2-yes-or-no" });
    const d = await db();
    const a2 = await content("luminol-a2-yes-or-no");
    const before = await d.select().from(classAssignments).where(eq(classAssignments.classId, c1.id));
    expect(before.some((r) => r.contentId === a2.id)).toBe(false);
    await runCard(me, turn.cards[1]);
    const after = await d.select().from(classAssignments).where(eq(classAssignments.classId, c1.id));
    expect(after.some((r) => r.contentId === a2.id)).toBe(true);
  });

  it("won't save an adapted plan that drops or changes a safety or amount step", async () => {
    const { me } = await setup();
    const turn = newTurn();
    const bad = await runTool(me, turn, "adapt_lesson", { lesson_slug: "luminol-a3-find-your-limit", constraints: "40 minutes", days: [{ title: "Day 1", minutes: 40, steps: ["Add a lot of peroxide and watch."] }] });
    expect(bad.isError).toBe(true);
    expect(bad.content).toMatch(/locked/);
    const lesson = JSON.parse((await runTool(me, turn, "get_lesson", { lesson_slug: "luminol-a3-find-your-limit" })).content) as { steps: string[]; safety_locked: string[] };
    const ok = await runTool(me, turn, "adapt_lesson", { lesson_slug: "luminol-a3-find-your-limit", constraints: "two 40-minute days", days: [{ title: "Day 1", minutes: 40, steps: [...lesson.safety_locked, ...lesson.steps.slice(0, 3)] }, { title: "Day 2", minutes: 40, steps: lesson.steps.slice(3) }] });
    expect(ok.isError).toBeUndefined();
    expect(turn.outputs).toHaveLength(1);
  });

  it("limits free kit-only teachers to 10 a month, keeps chats 30 days unless saved, reads dates", async () => {
    const t = await makeTeacher();
    const me = { teacherId: t.id, orgId: t.orgId!, name: t.name, isAdmin: true, currentClassId: null };
    for (let i = 0; i < 10; i++) await curieTurn({ me, message: "Explain why luminol glows" }, collect().emit, { forceLocal: true });
    const c = collect();
    await curieTurn({ me, message: "Explain why luminol glows" }, c.emit, { forceLocal: true });
    expect((c.events.find((e) => e.t === "error") as { message: string }).message).toMatch(/10 free questions/);
    expect(await purgeTeacherChats(new Date(Date.now() + 31 * 86400_000))).toBeGreaterThan(0);
    expect(findDate("Run A.2 on Mar 9", new Date("2027-01-10T00:00:00Z"))).toBe("2027-03-09");
    expect(findDate("on 3/9", new Date("2027-05-01T00:00:00Z"))).toBe("2028-03-09");
  });
});
