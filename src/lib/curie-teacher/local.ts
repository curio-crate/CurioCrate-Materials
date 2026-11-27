import "server-only";
import { brand } from "@/config/brand";
import { lockedSteps, runTool, type Me, type TurnState } from "./tools";

/*
 * Curie without a model: used when no Anthropic key is set (local development, CI evals). It picks tools with fixed
 * rules and writes short answers from their results, so every number still comes from code. It's deliberately plain;
 * the real assistant is the model.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Mar 9", "March 9", "3/9" or "2027-03-09" → YYYY-MM-DD (the next such date from today). */
export function findDate(text: string, today = new Date()) {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  let m: number | null = null;
  let dd: number | null = null;
  const named = text.toLowerCase().match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/);
  if (named) {
    m = MONTHS.indexOf(named[1]) + 1;
    dd = Number(named[2]);
  }
  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (!m && slash) {
    m = Number(slash[1]);
    dd = Number(slash[2]);
  }
  if (!m || !dd || m > 12 || dd > 31) return null;
  let y = today.getUTCFullYear();
  if (new Date(Date.UTC(y, m - 1, dd)) < new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))) y++;
  return `${y}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

const parse = <T>(s: string): T | null => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
};

type Ctx = { current_class_id: string | null; classes: { id: string; name: string; students: number }[]; my_teaching: { period_minutes: number | null } | null };
type Lesson = { slug: string; title: string; section: string | null; minutes: number | null; summary: string; steps: string[]; questions: string[]; safety_locked: string[] };
type Mats = { students: number; runs_needed: number; school_has_enough_for: number; refills_to_order: number; kits_to_order: number; order_item: "kit" | "refill" | null; order_total: string | null; price_each: string | null; uses_supplies: boolean };

const LESSON_BY_SECTION: Record<string, string> = {
  "A.0": "luminol-a0-predict",
  "A.1": "luminol-a1-why-it-glows",
  "A.2": "luminol-a2-yes-or-no",
  "A.3": "luminol-a3-find-your-limit",
  "A.4": "luminol-a4-whole-room",
  "A.5": "luminol-a5-who-fits",
};
const RUN = "luminol-a3-find-your-limit";

export async function localTurn(me: Me, message: string, turn: TurnState, say: (s: string) => void, tool: (n: string) => void) {
  const q = message.toLowerCase();
  const call = async (name: string, input: unknown) => {
    tool(name);
    return runTool(me, turn, name, input);
  };
  const ctx = parse<Ctx>((await call("get_teaching_context", {})).content);
  const allClasses = ctx?.classes.map((c) => c.id) ?? [];
  const section = message.match(/\bA\.([0-5])\b/i)?.[0].toUpperCase();
  const named = section ? LESSON_BY_SECTION[section] : null;
  const date = findDate(message);
  const getLesson = async (slug: string) => parse<Lesson>((await call("get_lesson", { lesson_slug: slug })).content);
  const materials = async (classIds?: string[]) => parse<Mats>((await call("compute_materials", { lesson_slug: RUN, class_ids: classIds })).content);

  // How is my class doing? Counts only.
  if (/how (did|is|are)|progress|finished|who finished/.test(q) && ctx?.current_class_id) {
    const p = parse<{ class: string; students: number; lessons: { lesson: string; finished: number }[] }>((await call("get_class_progress", { class_id: ctx.current_class_id })).content);
    if (!p) return say("I couldn't read that class.");
    const best = p.lessons.filter((l) => l.finished > 0);
    return say(`${p.class}: ${p.students} students. ${best.length ? best.map((l) => `${l.finished} of ${p.students} finished ${l.lesson}`).join("; ") : "Nobody has finished a lesson yet"}. (Counts only; I never see names.)`);
  }

  // Orders and deliveries.
  if (/\b(arriv|ship|deliver|on the way|what.*ordered|our orders?)\b/.test(q)) {
    const o = parse<{ orders: { number: string; item: string; quantity: number; status: string }[] }>((await call("get_school_orders", {})).content);
    if (!o?.orders.length) return say("Your school hasn't ordered anything yet.");
    return say(o.orders.slice(0, 5).map((x) => `${x.quantity} × ${x.item}: ${x.status} (${x.number})`).join("\n"));
  }

  // Ask an admin / write an email.
  if (/\b(email|message|ask (the|my) (admin|principal|lead)|approve)\b/.test(q)) {
    await call("draft_message", { to: "school_admin", subject: `Please approve our ${brand.shortName} order`, body: `Hi,\n\nCould you review and submit the school cart in ${brand.shortName} (Orders)? It has the refills our classes need for the Luminol lab.\n\nThanks!` });
    return say("Here's a draft to your school admin. Copy it and send it yourself.");
  }

  // Exit ticket / vocabulary / easier reading.
  if (/exit ticket|vocab|easier|simpler|reading level|spanish/.test(q)) {
    const l = await getLesson(named ?? "luminol-a1-why-it-glows");
    if (!l) return say("I couldn't find that lesson.");
    if (/spanish/.test(q)) return say(`A Spanish version needs Curie's full AI, which isn't switched on here. ${l.title} is in the manual in English.`);
    const exit = /exit ticket/.test(q);
    const items = exit ? (l.questions.length ? l.questions.slice(0, 5) : [`In one sentence: what did ${l.title.replace(/^A\.\d /, "")} show?`]) : [l.summary, ...l.steps.filter((s) => !lockedSteps([{ type: "steps", items: [s] }]).length).slice(0, 4)];
    await call("make_handout", { lesson_slug: l.slug, type: exit ? "exit_ticket" : /vocab/.test(q) ? "vocabulary" : "simpler_reading", level: "grade 6", title: `${l.section ?? ""} ${exit ? "exit ticket" : "reading"}`.trim(), items });
    return say(`Saved a printable ${exit ? "exit ticket" : "handout"} for ${l.title}, from the lesson's own questions. Open it below.`);
  }

  // Fit Luminol into a unit.
  if (/\b(unit|pacing|where does|curriculum|openscied|chemical reactions)\b/.test(q)) {
    const found = parse<{ lessons: { slug: string; title: string }[] }>((await call("search_lessons", { query: "chemical reaction luminol" })).content);
    const m = await materials(allClasses);
    const per = ctx?.my_teaching?.period_minutes ?? null;
    if (date) await call("schedule_lesson", { class_ids: allClasses, lesson_slug: LESSON_BY_SECTION["A.2"], date });
    if (m?.order_item) await call("add_to_school_cart", { item: m.order_item, lesson_slug: RUN });
    return say(
      [
        `Luminol fits where your unit asks how you can tell a chemical reaction happened: light is the evidence (A.1), with a copper control (A.2) and the six-well screen (A.3).`,
        per ? `With ${per}-minute periods, run A.2 on day 1 and A.3 on day 2.` : `Tell me your period length (My teaching) and I'll split it into days.`,
        m ? `${m.students} students need ${m.runs_needed} runs; your school has enough for ${m.school_has_enough_for}${m.order_item ? `, so ${m.order_item === "kit" ? m.kits_to_order : m.refills_to_order} ${m.order_item === "kit" ? "kits" : "refills"} to order (${m.order_total})` : ""}.` : "",
        found?.lessons.length ? `Lessons: ${found.lessons.slice(0, 4).map((l) => l.title).join("; ")}.` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  // Short on time: split the lesson, keeping the locked steps word for word.
  const minutes = Number(q.match(/(\d{2,3})\s*(-|\s)?min/)?.[1] ?? 0) || (/short|split|two days|2 days/.test(q) ? ctx?.my_teaching?.period_minutes ?? 40 : 0);
  if (minutes) {
    const l = await getLesson(named ?? RUN);
    if (!l) return say("I couldn't find that lesson.");
    const total = l.minutes ?? minutes;
    const days = Math.max(1, Math.ceil(total / minutes));
    const per = Math.ceil(l.steps.length / days);
    const safety = l.safety_locked.filter((x) => !l.steps.includes(x)); // the safety box opens day 1, word for word
    const plan = Array.from({ length: days }, (_, i) => ({ title: `Day ${i + 1}`, minutes: Math.min(minutes, Math.ceil(total / days)), steps: [...(i === 0 ? safety : []), ...l.steps.slice(i * per, (i + 1) * per)] })).filter((d) => d.steps.length);
    const r = await call("adapt_lesson", { lesson_slug: l.slug, constraints: `${minutes}-minute periods`, days: plan });
    return say(r.isError ? `I couldn't save that plan: ${r.content}` : `${l.title} takes ${total} minutes, so it splits over ${plan.length} ${plan.length === 1 ? "day" : "days"} of ${minutes} minutes. Safety and amount steps stay word for word. Saved as a draft below.`);
  }

  // What to order.
  if (/\b(order|refills?|need to buy|supplies|what do i need)\b/.test(q)) {
    const m = await materials(/this class|my class\b/.test(q) && ctx?.current_class_id ? [ctx.current_class_id] : allClasses);
    if (!m) return say("Make a class first, then I can work out what you need.");
    const n = m.order_item === "kit" ? m.kits_to_order : m.refills_to_order;
    if (m.order_item) await call("add_to_school_cart", { item: m.order_item, lesson_slug: RUN });
    return say(m.order_item ? `For the A.3 screen, your ${m.students} students need ${m.runs_needed} runs. Your school has enough for ${m.school_has_enough_for}, so order ${n} ${m.order_item === "kit" ? "kits (one per student)" : "refills"} (${m.price_each} each, ${m.order_total}). Confirm below to put them in the school cart.` : `Your school has enough for all ${m.students} students (${m.school_has_enough_for} runs left). Nothing to order.`);
  }

  // Share / schedule.
  if (/\b(share|schedule|plan|teach)\b/.test(q) && (named || date)) {
    const slug = named ?? LESSON_BY_SECTION["A.2"];
    const ids = /all|every|period 1.?4|my classes/.test(q) ? allClasses : ctx?.current_class_id ? [ctx.current_class_id] : allClasses;
    if (date) await call("schedule_lesson", { class_ids: ids, lesson_slug: slug, date });
    else await call("share_lesson", { class_ids: ids, lesson_slug: slug });
    return say(`Ready. Confirm below.`);
  }

  // Explain something.
  if (/\b(explain|why|what is|how does)\b/.test(q)) {
    const l = await getLesson(named ?? "luminol-a1-why-it-glows");
    return say(l ? `${l.summary} (From ${l.title}.)` : "I couldn't find that in the lessons.");
  }

  // Anything else: look it up.
  const found = parse<{ lessons: { title: string }[] }>((await call("search_lessons", { query: message.slice(0, 200) })).content);
  say(found?.lessons.length ? `These lessons match: ${found.lessons.slice(0, 5).map((l) => l.title).join("; ")}.` : "I don't have a lesson on that. Try asking about a kit you have.");
}
