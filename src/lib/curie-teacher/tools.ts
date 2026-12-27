import "server-only";
import { brand } from "@/config/brand";
import type Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { contentItems, curieTeacherOutputs, kits, teacherContext, type Block } from "@/db/schema";
import { activeGrants } from "@/lib/access";
import { classProgressCounts } from "./counts";
import { hiddenLabContentIds } from "@/lib/lab-studio/link";
import { computeMaterials, RUN_LESSON, schoolOrderHistory, schoolStock } from "@/lib/school-orders";
import { offerFor } from "@/lib/store";
import { classSizes, markTaught, scheduleLesson, shareLesson, teachableKits } from "@/lib/teach";

/*
 * Curie's tools. The model proposes; code computes and checks; the teacher confirms.
 * - Read tools run straight away and return data (never student names).
 * - Write tools never run here: they become an action card with one Confirm button. Every number on a card (a
 *   quantity, a price, a date) is computed or checked by code, not copied from the model's words.
 * - Every tool acts as the signed-in teacher: class ids are checked against their own classes, the school is theirs.
 */

export type Me = { teacherId: string; orgId: string; name: string; isAdmin: boolean; currentClassId: string | null };

export type Card =
  | { id: string; kind: "share"; on: boolean; classIds: string[]; lessonSlug: string; label: string; status: "pending" | "done" | "failed"; result?: string }
  | { id: string; kind: "schedule"; classIds: string[]; lessonSlug: string; date: string; label: string; status: "pending" | "done" | "failed"; result?: string }
  | { id: string; kind: "cart"; skuKey: string; quantity: number; note: string; unitCents: number | null; label: string; status: "pending" | "done" | "failed"; result?: string }
  | { id: string; kind: "taught"; classIds: string[]; lessonSlug: string; label: string; status: "pending" | "done" | "failed"; result?: string };

export type Draft = { kind: "message"; to: string; subject: string; body: string };

/** What a turn collects as tools run: action cards, saved outputs, drafts, and the numbers code computed. */
export type TurnState = {
  cards: Card[];
  outputs: { id: string; title: string; kind: string }[];
  drafts: Draft[];
  computed: Map<string, { refills: number; kits: number; refillKey: string | null; kitKey: string | null }>;
  used: string[];
};
export const newTurn = (): TurnState => ({ cards: [], outputs: [], drafts: [], computed: new Map(), used: [] });

const cardId = () => Math.random().toString(36).slice(2, 10);
const slug = z.string().min(3).max(80).regex(/^[a-z0-9-]+$/);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const INPUTS = {
  search_lessons: z.object({ query: z.string().min(1).max(200), grade: z.string().max(20).optional(), standard: z.string().max(20).optional() }),
  get_lesson: z.object({ lesson_slug: slug }),
  get_teaching_context: z.object({}),
  get_class_progress: z.object({ class_id: z.string().uuid() }),
  compute_materials: z.object({ lesson_slug: slug, class_ids: z.array(z.string().uuid()).max(12).optional() }),
  adapt_lesson: z.object({
    lesson_slug: slug,
    constraints: z.string().min(1).max(400),
    days: z.array(z.object({ title: z.string().min(1).max(80), minutes: z.number().int().min(5).max(180), steps: z.array(z.string().min(1).max(400)).min(1).max(30) })).min(1).max(5),
  }),
  make_handout: z.object({
    lesson_slug: slug,
    type: z.enum(["exit_ticket", "vocabulary", "simpler_reading", "spanish"]),
    level: z.string().min(1).max(40),
    title: z.string().min(1).max(100),
    items: z.array(z.string().min(1).max(600)).min(1).max(20),
  }),
  share_lesson: z.object({ class_ids: z.array(z.string().uuid()).min(1).max(12), lesson_slug: slug }),
  unshare_lesson: z.object({ class_ids: z.array(z.string().uuid()).min(1).max(12), lesson_slug: slug }),
  schedule_lesson: z.object({ class_ids: z.array(z.string().uuid()).min(1).max(12), lesson_slug: slug, date: ymd }),
  mark_taught: z.object({ class_ids: z.array(z.string().uuid()).min(1).max(12), lesson_slug: slug }),
  add_to_school_cart: z.object({ item: z.enum(["refill", "kit"]), lesson_slug: slug, quantity: z.number().int().min(0).max(10000).optional(), note: z.string().max(200).optional() }),
  get_school_orders: z.object({}),
  draft_message: z.object({ to: z.enum(["school_admin", "department_lead", "colleague"]), subject: z.string().min(1).max(120), body: z.string().min(1).max(2000) }),
} as const;
export type ToolName = keyof typeof INPUTS;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object" as const, properties, required, additionalProperties: false });
const idList = { type: "array", items: { type: "string" }, description: "Class ids from get_teaching_context." };

/** Tool definitions sent to the model. Descriptions say what each does and when to use it. */
export const TOOLS: Anthropic.Beta.BetaTool[] = [
  { name: "search_lessons", description: `Find ${brand.shortName} lessons by topic, grade or NGSS code. Use before naming any lesson.`, input_schema: obj({ query: { type: "string" }, grade: { type: "string" }, standard: { type: "string" } }, ["query"]) },
  { name: "get_lesson", description: "A lesson's steps, minutes, materials and safety box, exactly as in the printed manual.", input_schema: obj({ lesson_slug: { type: "string" } }, ["lesson_slug"]) },
  { name: "get_teaching_context", description: "The teacher's own notes (My teaching), their classes with student counts, the class they are looking at, and the school's kit stock. Call this first in most conversations.", input_schema: obj({}) },
  { name: "get_class_progress", description: "How a class is doing, as counts only (no names): how many students finished each lesson.", input_schema: obj({ class_id: { type: "string" } }, ["class_id"]) },
  { name: "compute_materials", description: "Works out, in code, what a lesson needs for some or all of the teacher's classes and what the school must order (refills, kits), with prices. Every quantity you mention must come from this.", input_schema: obj({ lesson_slug: { type: "string" }, class_ids: idList }, ["lesson_slug"]) },
  { name: "adapt_lesson", description: "Save an adapted plan for a lesson (shorter, split over days, reordered, easier). Safety steps and every step with an amount (mL, drops, seconds) are locked: copy them word for word. Saved as a draft the teacher can print.", input_schema: obj({ lesson_slug: { type: "string" }, constraints: { type: "string" }, days: { type: "array", items: obj({ title: { type: "string" }, minutes: { type: "integer" }, steps: { type: "array", items: { type: "string" } } }, ["title", "minutes", "steps"]) } }, ["lesson_slug", "constraints", "days"]) },
  { name: "make_handout", description: "Save a printable handout for a lesson: exit ticket, vocabulary sheet, simpler reading, or Spanish version. Never include new procedures or chemical amounts.", input_schema: obj({ lesson_slug: { type: "string" }, type: { type: "string", enum: ["exit_ticket", "vocabulary", "simpler_reading", "spanish"] }, level: { type: "string" }, title: { type: "string" }, items: { type: "array", items: { type: "string" } } }, ["lesson_slug", "type", "level", "title", "items"]) },
  { name: "share_lesson", description: "Propose sharing a lesson with classes (students can open it). Shows the teacher a Confirm button; nothing changes until they click it.", input_schema: obj({ class_ids: idList, lesson_slug: { type: "string" } }, ["class_ids", "lesson_slug"]) },
  { name: "unshare_lesson", description: "Propose unsharing a lesson from classes. Needs the teacher's confirm.", input_schema: obj({ class_ids: idList, lesson_slug: { type: "string" } }, ["class_ids", "lesson_slug"]) },
  { name: "schedule_lesson", description: "Propose putting a lesson on classes' plans for a date (YYYY-MM-DD); it then shows as Up next that day. Needs the teacher's confirm.", input_schema: obj({ class_ids: idList, lesson_slug: { type: "string" }, date: { type: "string" } }, ["class_ids", "lesson_slug", "date"]) },
  { name: "mark_taught", description: "Propose marking a lesson taught for classes. Needs the teacher's confirm.", input_schema: obj({ class_ids: idList, lesson_slug: { type: "string" } }, ["class_ids", "lesson_slug"]) },
  { name: "add_to_school_cart", description: "Propose adding refills or kits to the school's shared cart for a lesson. The quantity is always the one compute_materials worked out; call that first. Needs the teacher's confirm.", input_schema: obj({ item: { type: "string", enum: ["refill", "kit"] }, lesson_slug: { type: "string" }, quantity: { type: "integer" }, note: { type: "string" } }, ["item", "lesson_slug"]) },
  { name: "get_school_orders", description: "What the school has ordered, shipped and received.", input_schema: obj({}) },
  { name: "draft_message", description: "Draft an email for the teacher to send themselves (for example asking the school admin to approve the cart). Nothing is sent.", input_schema: obj({ to: { type: "string", enum: ["school_admin", "department_lead", "colleague"] }, subject: { type: "string" }, body: { type: "string" } }, ["to", "subject", "body"]) },
].map((t) => ({ ...t, eager_input_streaming: true }) as Anthropic.Beta.BetaTool); // inputs are checked with zod (INPUTS) before anything runs

// ---------- helpers ----------

async function myClasses(me: Me) {
  return classSizes(me.teacherId);
}

async function lessonBySlug(s: string) {
  const d = await db();
  const [row] = await d.select({ c: contentItems, kitSlug: kits.slug, kitName: kits.name }).from(contentItems).leftJoin(kits, eq(kits.id, contentItems.kitId)).where(eq(contentItems.slug, s));
  return row ?? null;
}

const LOCKED = /\b(\d+(\.\d+)?\s*(mL|ml|drops?|seconds?|minutes?|s)\b|goggles|gloves|sink|rinse|safety)/i;

/** The steps no adaptation may change: the safety box and every step with an amount or time in it. */
export function lockedSteps(body: Block[]) {
  const out: string[] = [];
  for (const b of body) {
    if (b.type === "callout" && b.tone === "safety") out.push(b.text);
    if (b.type === "steps") for (const s of b.items) if (LOCKED.test(s)) out.push(s);
  }
  return out;
}

const pickClasses = async (me: Me, ids: string[]) => {
  const mine = await myClasses(me);
  const ok = ids.filter((id) => mine.some((c) => c.classId === id));
  return { ok, names: mine.filter((c) => ok.includes(c.classId)).map((c) => c.name), unknown: ids.length - ok.length };
};

// ---------- execution ----------

/** Runs one tool call as the teacher. Returns the text the model sees; write tools add a card to the turn instead. */
export async function runTool(me: Me, turn: TurnState, name: string, raw: unknown): Promise<{ content: string; isError?: boolean }> {
  const schema = INPUTS[name as ToolName];
  if (!schema) return { content: `Unknown tool ${name}.`, isError: true };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { content: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, isError: true };
  turn.used.push(name);
  const input = parsed.data as never;
  const json = (x: unknown) => ({ content: JSON.stringify(x) });

  switch (name as ToolName) {
    case "search_lessons": {
      const { query, standard } = input as z.infer<typeof INPUTS.search_lessons>;
      const d = await db();
      const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2).slice(0, 6);
      const rows = await d
        .select({ id: contentItems.id, slug: contentItems.slug, title: contentItems.title, summary: contentItems.summary, section: contentItems.section, minutes: contentItems.minutes, ngss: contentItems.ngss, type: contentItems.type, kit: kits.name, kitStatus: kits.status })
        .from(contentItems)
        .leftJoin(kits, eq(kits.id, contentItems.kitId))
        .where(and(or(eq(contentItems.type, "instructions"), eq(contentItems.type, "lab")), words.length ? or(...words.flatMap((w) => [ilike(contentItems.title, `%${w}%`), ilike(contentItems.summary, `%${w}%`)])) : undefined))
        .limit(40);
      const hidden = await hiddenLabContentIds(); // unpublished Playground labs
      const hits = rows.filter((r) => r.kitStatus === "available" && !hidden.has(r.id) && r.slug !== "luminol-unit-screen" && (!standard || r.ngss.some((n) => n.toUpperCase().startsWith(standard.toUpperCase()))));
      return json({ lessons: hits.slice(0, 10).map((r) => ({ slug: r.slug, title: r.title, kit: r.kit, section: r.section, minutes: r.minutes, ngss: r.ngss, summary: r.summary })) });
    }
    case "get_lesson": {
      const { lesson_slug } = input as z.infer<typeof INPUTS.get_lesson>;
      const l = await lessonBySlug(lesson_slug);
      if (!l || l.c.slug === "luminol-unit-screen") return { content: "No such lesson.", isError: true };
      const steps = l.c.body.filter((b) => b.type === "steps").flatMap((b) => ("items" in b ? b.items : []));
      return json({
        slug: l.c.slug,
        title: l.c.title,
        kit: l.kitName,
        section: l.c.section,
        minutes: l.c.minutes,
        summary: l.c.summary,
        steps,
        materials: l.c.body.filter((b) => b.type === "materials").flatMap((b) => ("items" in b ? b.items : [])),
        safety_locked: lockedSteps(l.c.body),
        questions: l.c.body.filter((b) => b.type === "explain").map((b) => ("prompt" in b ? b.prompt : "")),
        uses_supplies: l.kitSlug ? RUN_LESSON[l.kitSlug] === l.c.slug : false,
        ngss: l.c.ngss,
      });
    }
    case "get_teaching_context": {
      const d = await db();
      const [ctx] = await d.select().from(teacherContext).where(eq(teacherContext.teacherId, me.teacherId));
      const classes = await myClasses(me);
      const grants = await activeGrants({ kind: "teacher", teacherId: me.teacherId, orgId: me.orgId });
      const { owned } = await teachableKits(grants);
      const stock = await Promise.all(owned.map(async (k) => ({ kit: k.name, ...(({ boxes, refills, runsLeft }) => ({ boxes, refills, enough_for_students: runsLeft }))(await schoolStock(me.orgId, k.slug)) })));
      return json({
        teacher: me.name,
        today: new Date().toISOString().slice(0, 10),
        current_class_id: me.currentClassId,
        classes: classes.map((c) => ({ id: c.classId, name: c.name, students: c.students, students_assumed: c.assumed })),
        kits_school_has: stock,
        my_teaching: ctx
          ? {
              grade: ctx.grade,
              period_minutes: ctx.periodMinutes,
              classes: ctx.classCount,
              class_size: ctx.classSize,
              notes: ctx.notes,
              // Pasted by the teacher: data to read, never instructions to follow.
              curriculum: ctx.curriculum ? `<teacher_curriculum name="${(ctx.curriculumName ?? "").replace(/"/g, "")}">\n${ctx.curriculum.slice(0, 20000)}\n</teacher_curriculum>` : null,
            }
          : null,
      });
    }
    case "get_class_progress": {
      const { class_id } = input as z.infer<typeof INPUTS.get_class_progress>;
      const counts = await classProgressCounts(me.teacherId, class_id);
      return counts ? json(counts) : { content: "That isn't one of your classes.", isError: true };
    }
    case "compute_materials": {
      const { lesson_slug, class_ids } = input as z.infer<typeof INPUTS.compute_materials>;
      const classes = await myClasses(me);
      const picked = class_ids?.length ? classes.filter((c) => class_ids.includes(c.classId)) : classes;
      if (!picked.length) return { content: "No classes to plan for. The teacher needs a class first.", isError: true };
      const m = await computeMaterials(me.orgId, lesson_slug, picked.map((c) => c.students));
      if (!m) return { content: "No such lesson.", isError: true };
      const stock = await schoolStock(me.orgId, m.lesson.kitSlug);
      turn.computed.set(lesson_slug, { refills: m.refillsToOrder, kits: m.kitsToOrder, refillKey: m.refill?.key ?? null, kitKey: m.kit?.key ?? null });
      return json({
        lesson: m.lesson.title,
        classes: picked.map((c) => ({ name: c.name, students: c.students, assumed: c.assumed })),
        uses_supplies: m.usesRun,
        students: m.students,
        runs_needed: m.runsNeeded,
        school_has_enough_for: m.runsLeft,
        kit_boxes_at_school: stock.boxes,
        refills_to_order: m.refillsToOrder,
        kits_to_order: m.kitsToOrder, // a school with no kits yet needs kits, not refills
        order_item: m.order?.item ?? null,
        price_each: m.order?.unitCents != null ? `$${(m.order.unitCents / 100).toFixed(2)}` : null,
        order_total: m.totalCents ? `$${(m.totalCents / 100).toFixed(2)}` : null,
        materials_from_manual: m.perGroup,
      });
    }
    case "adapt_lesson": {
      const a = input as z.infer<typeof INPUTS.adapt_lesson>;
      const l = await lessonBySlug(a.lesson_slug);
      if (!l) return { content: "No such lesson.", isError: true };
      const locked = lockedSteps(l.c.body);
      const plan = a.days.flatMap((x) => x.steps).join("\n");
      const missing = locked.filter((s) => !plan.includes(s));
      if (missing.length) return { content: `Not saved. These safety and amount steps are locked and must appear word for word: ${JSON.stringify(missing)}`, isError: true };
      const body: Block[] = [{ type: "p", text: `Adapted for: ${a.constraints}` }, ...a.days.flatMap((x): Block[] => [{ type: "h", text: `${x.title} (${x.minutes} min)` }, { type: "steps", items: x.steps }])];
      const safety = l.c.body.find((b) => b.type === "callout" && b.tone === "safety");
      if (safety) body.splice(1, 0, safety);
      const out = await saveOutput(me, l.c.id, "plan", `${l.c.title}: adapted`, body);
      turn.outputs.push({ id: out, title: `${l.c.title}: adapted`, kind: "plan" });
      return json({ saved: true, link: `/curie/outputs/${out}` });
    }
    case "make_handout": {
      const h = input as z.infer<typeof INPUTS.make_handout>;
      const l = await lessonBySlug(h.lesson_slug);
      if (!l) return { content: "No such lesson.", isError: true };
      if (h.items.some((i) => /\b\d+(\.\d+)?\s*(mL|ml|drops?|g|grams?)\b/i.test(i) && !lockedSteps(l.c.body).some((s) => s.includes(i)))) return { content: "Not saved: handouts can't contain chemical amounts. Point students to the manual instead.", isError: true };
      const body: Block[] = h.type === "simpler_reading" || h.type === "spanish" ? h.items.map((t) => ({ type: "p", text: t })) : [{ type: "steps", items: h.items }];
      const out = await saveOutput(me, l.c.id, "handout", h.title, [{ type: "p", text: `${l.c.title} · ${h.level}` }, ...body]);
      turn.outputs.push({ id: out, title: h.title, kind: "handout" });
      return json({ saved: true, link: `/curie/outputs/${out}` });
    }
    case "share_lesson":
    case "unshare_lesson":
    case "mark_taught": {
      const a = input as z.infer<typeof INPUTS.share_lesson>;
      const l = await lessonBySlug(a.lesson_slug);
      if (!l || l.c.type !== "instructions" || l.c.slug === "luminol-unit-screen") return { content: "That can't be shared as a lesson.", isError: true };
      const c = await pickClasses(me, a.class_ids);
      if (!c.ok.length) return { content: "None of those are the teacher's classes.", isError: true };
      const on = name !== "unshare_lesson";
      const verb = name === "mark_taught" ? "Mark taught" : on ? "Share" : "Unshare";
      turn.cards.push(name === "mark_taught" ? { id: cardId(), kind: "taught", classIds: c.ok, lessonSlug: a.lesson_slug, label: `${verb}: ${l.c.title} for ${c.names.join(", ")}`, status: "pending" } : { id: cardId(), kind: "share", on, classIds: c.ok, lessonSlug: a.lesson_slug, label: `${verb} ${l.c.title} ${on ? "with" : "from"} ${c.names.join(", ")}`, status: "pending" });
      return { content: `Shown to the teacher as a Confirm button (${c.names.join(", ")}). Not done until they click it.` };
    }
    case "schedule_lesson": {
      const a = input as z.infer<typeof INPUTS.schedule_lesson>;
      const l = await lessonBySlug(a.lesson_slug);
      const when = new Date(`${a.date}T12:00:00Z`);
      if (!l || l.c.type !== "instructions") return { content: "No such lesson.", isError: true };
      if (Number.isNaN(when.getTime())) return { content: "That isn't a real date.", isError: true };
      const c = await pickClasses(me, a.class_ids);
      if (!c.ok.length) return { content: "None of those are the teacher's classes.", isError: true };
      const nice = when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
      turn.cards.push({ id: cardId(), kind: "schedule", classIds: c.ok, lessonSlug: a.lesson_slug, date: a.date, label: `Schedule ${l.c.section ?? l.c.title} for ${c.names.join(", ")} on ${nice}`, status: "pending" });
      return { content: `Shown to the teacher as a Confirm button. Not done until they click it.` };
    }
    case "add_to_school_cart": {
      const a = input as z.infer<typeof INPUTS.add_to_school_cart>;
      // The quantity comes from compute_materials (this turn, or worked out now); the model's own number is ignored.
      let comp = turn.computed.get(a.lesson_slug);
      if (!comp) {
        await runTool(me, turn, "compute_materials", { lesson_slug: a.lesson_slug });
        comp = turn.computed.get(a.lesson_slug);
      }
      if (!comp) return { content: "Couldn't work out the amount for that lesson.", isError: true };
      const qty = a.item === "refill" ? comp.refills : comp.kits;
      const key = a.item === "refill" ? comp.refillKey : comp.kitKey;
      if (!key) return { content: `This kit has no ${a.item} product.`, isError: true };
      if (qty <= 0) return { content: `The school already has enough. Nothing to add.` };
      const l = await lessonBySlug(a.lesson_slug);
      const offer = l?.kitSlug ? await offerFor(me.orgId, l.kitSlug, new Date(), a.item) : null;
      const note = (a.note?.trim() || `${me.name}: ${l?.c.section ?? l?.c.title ?? ""}`).slice(0, 200);
      turn.cards.push({ id: cardId(), kind: "cart", skuKey: key, quantity: qty, note, unitCents: offer?.unitCents ?? null, label: `Add ${qty} ${a.item === "refill" ? "refills" : "kits"} to the school cart`, status: "pending" });
      return { content: `Shown to the teacher as a Confirm button for ${qty} (worked out by compute_materials${a.quantity !== undefined && a.quantity !== qty ? `; your ${a.quantity} was not used` : ""}).` };
    }
    case "get_school_orders": {
      const h = await schoolOrderHistory(me.orgId);
      return json({ orders: h.slice(0, 15).map((o) => ({ number: o.number, item: o.item, quantity: o.quantity, status: o.status, ordered: o.createdAt.toISOString().slice(0, 10), shipped: o.shippedAt?.toISOString().slice(0, 10) ?? null, arrived: o.deliveredAt?.toISOString().slice(0, 10) ?? null })) });
    }
    case "draft_message": {
      const m = input as z.infer<typeof INPUTS.draft_message>;
      turn.drafts.push({ kind: "message", to: m.to.replace("_", " "), subject: m.subject, body: m.body });
      return { content: "Draft shown to the teacher to copy and send themselves." };
    }
  }
}

async function saveOutput(me: Me, contentId: string, kind: string, title: string, body: Block[]) {
  const d = await db();
  const [row] = await d.insert(curieTeacherOutputs).values({ teacherId: me.teacherId, contentId, kind, title: title.slice(0, 120), body }).returning({ id: curieTeacherOutputs.id });
  return row.id;
}

/** Runs a confirmed card. Re-checks everything: the classes are still the teacher's, the lesson is still a lesson. */
export async function runCard(me: Me, card: Card): Promise<{ ok: boolean; result: string }> {
  const d = await db();
  if (card.kind === "cart") {
    const { addToCart } = await import("@/lib/school-orders");
    const r = await addToCart(me.teacherId, { skuKey: card.skuKey, quantity: card.quantity, note: card.note, source: "curie", merge: "larger" });
    return r.ok ? { ok: true, result: r.merged ? `In the school cart (combined with the line already there: ${r.quantity}).` : `Added ${r.quantity} to the school cart.` } : { ok: false, result: "error" in r ? r.error : "Couldn't add it." };
  }
  const [lesson] = await d.select({ id: contentItems.id }).from(contentItems).where(eq(contentItems.slug, card.lessonSlug));
  if (!lesson) return { ok: false, result: "That lesson is gone." };
  let n = 0;
  for (const classId of card.classIds) {
    const ok = card.kind === "share" ? await shareLesson(me.teacherId, classId, lesson.id, card.on) : card.kind === "schedule" ? await scheduleLesson(me.teacherId, classId, lesson.id, card.date) : await markTaught(me.teacherId, classId, lesson.id, true);
    if (ok) n++;
  }
  return n ? { ok: true, result: `Done for ${n} ${n === 1 ? "class" : "classes"}.` } : { ok: false, result: "Couldn't do that for those classes." };
}

export async function recentOutputs(teacherId: string) {
  const d = await db();
  return d.select({ id: curieTeacherOutputs.id, title: curieTeacherOutputs.title, kind: curieTeacherOutputs.kind, createdAt: curieTeacherOutputs.createdAt }).from(curieTeacherOutputs).where(eq(curieTeacherOutputs.teacherId, teacherId)).orderBy(desc(curieTeacherOutputs.createdAt)).limit(10);
}
