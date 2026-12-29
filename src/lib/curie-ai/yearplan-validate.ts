/*
 * Year planner hard rules (docs/curie-ai/plan.pdf, "Mode B: year plan to weekly kits", step 4 "Validate"). PURE: no
 * database, no session, no clock (today is passed in), so every rule is unit tested directly.
 *
 * The model only proposes kit_ids. Everything a teacher relies on is computed here from the catalog: whether the kit
 * exists and is active, periods_needed, owned, order_by, and whether the week breaks a rule. A week that breaks a rule
 * keeps no kit (kit_id null), gets state "flagged" and a plain-language flag. A week with no good kit gets kit_id null
 * and a fit_reason, never a forced weak match.
 */

// ---------------------------------------------------------------- dates (UTC, "YYYY-MM-DD")

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** A real calendar date in YYYY-MM-DD form (2027-02-30 is not). */
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = ISO.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso: string, n: number) => fromMs(toMs(iso) + n * DAY_MS);
/** 0 = Monday ... 6 = Sunday. */
export const weekday = (iso: string) => (new Date(toMs(iso)).getUTCDay() + 6) % 7;
export const mondayOf = (iso: string) => addDays(iso, -weekday(iso));
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY_MS);
/** Today's date in UTC as YYYY-MM-DD. */
export const isoToday = (now = new Date()) => now.toISOString().slice(0, 10);

// ---------------------------------------------------------------- the school calendar

export type DateRange = { start: string; end: string };
/** What the teacher gives with the plan. Stored as the plan's `calendar` jsonb. */
export type PlanCalendar = { startDate: string; endDate: string; holidays: DateRange[]; testingWeeks: string[] };
/** One Monday-start week of the school year. teaching_days always come from here, never from the model. */
export type CalendarWeek = { weekStart: string; teachingDays: number; testing: boolean };

/** A school year is at most this long (about 14 months), so a typo can't create years of weeks. */
export const MAX_WEEKS = 60;
const MAX_RANGES = 80;

const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined) return o[k];
  return undefined;
};

/**
 * Reads the calendar a teacher sent (snake_case or camelCase keys). Holidays are date ranges ({ start, end }, or a
 * single date); testing weeks are any date inside the week (normalized to its Monday).
 */
export function parseCalendar(raw: unknown): { ok: true; calendar: PlanCalendar } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Add the school calendar: a start date and an end date." };
  const o = raw as Record<string, unknown>;
  const startDate = pick(o, "start_date", "startDate");
  const endDate = pick(o, "end_date", "endDate");
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) return { ok: false, error: "Start and end dates must be real dates (YYYY-MM-DD)." };
  if (endDate < startDate) return { ok: false, error: "The end date is before the start date." };
  if (daysBetween(mondayOf(startDate), endDate) >= MAX_WEEKS * 7) return { ok: false, error: `A plan can cover at most ${MAX_WEEKS} weeks.` };
  const rawHolidays = pick(o, "holidays") ?? [];
  const rawTesting = pick(o, "testing_weeks", "testingWeeks") ?? [];
  if (!Array.isArray(rawHolidays) || !Array.isArray(rawTesting)) return { ok: false, error: "Holidays and testing weeks must be lists." };
  if (rawHolidays.length > MAX_RANGES || rawTesting.length > MAX_RANGES) return { ok: false, error: "Too many holidays or testing weeks." };
  const holidays: DateRange[] = [];
  for (const h of rawHolidays) {
    const r = typeof h === "string" ? { start: h, end: h } : h && typeof h === "object" ? { start: (h as Record<string, unknown>).start, end: (h as Record<string, unknown>).end ?? (h as Record<string, unknown>).start } : null;
    if (!r || !isIsoDate(r.start) || !isIsoDate(r.end) || r.end < r.start) return { ok: false, error: "Each holiday needs a start and end date (YYYY-MM-DD)." };
    holidays.push({ start: r.start, end: r.end });
  }
  const testingWeeks: string[] = [];
  for (const t of rawTesting) {
    if (!isIsoDate(t)) return { ok: false, error: "Each testing week must be a date (YYYY-MM-DD)." };
    const monday = mondayOf(t);
    if (!testingWeeks.includes(monday)) testingWeeks.push(monday);
  }
  return { ok: true, calendar: { startDate, endDate, holidays, testingWeeks } };
}

/**
 * The plan's weeks: every Monday from the start date's week to the end date's week. teaching_days = weekdays inside
 * [startDate, endDate] that aren't holidays. Testing weeks have 0 teaching days.
 */
export function buildCalendar(cal: PlanCalendar): CalendarWeek[] {
  const weeks: CalendarWeek[] = [];
  const testing = new Set(cal.testingWeeks.map(mondayOf));
  const isHoliday = (d: string) => cal.holidays.some((h) => d >= h.start && d <= h.end);
  for (let monday = mondayOf(cal.startDate); monday <= cal.endDate && weeks.length < MAX_WEEKS; monday = addDays(monday, 7)) {
    let days = 0;
    for (let i = 0; i < 5; i++) {
      const d = addDays(monday, i);
      if (d >= cal.startDate && d <= cal.endDate && !isHoliday(d)) days++;
    }
    const isTesting = testing.has(monday);
    weeks.push({ weekStart: monday, teachingDays: isTesting ? 0 : days, testing: isTesting });
  }
  return weeks;
}

// ---------------------------------------------------------------- the hard rules

/** The catalog facts the rules need (from curie_kit_catalog, never from the model). */
export type KitFacts = { kitId: string; status: string; classPeriods: number; prerequisites: string[]; leadTimeDays: number };

export type RuleContext = {
  catalog: ReadonlyMap<string, KitFacts>;
  /** Catalog kit_ids the school already owns. */
  owned: ReadonlySet<string>;
  kitsPerWeek: number;
  allowRepeats: boolean;
  /** YYYY-MM-DD; order_by dates before this have passed. */
  today: string;
};

/** A kit already on the schedule (other weeks, or other slots of the same week). */
export type Placed = { weekStart: string; slot: number; kitId: string };
export type WeekSlot = { weekStart: string; slot: number; teachingDays: number; kitId: string | null };

export const normKitId = (s: string) => s.trim().toUpperCase();

/** periods_needed, owned and order_by for a kit in a week, computed from the catalog. order_by is null when owned. */
export function kitFacts(kitId: string, weekStart: string, ctx: Pick<RuleContext, "catalog" | "owned">) {
  const k = ctx.catalog.get(normKitId(kitId));
  if (!k) return { periodsNeeded: null, owned: null, orderBy: null };
  const owned = ctx.owned.has(k.kitId);
  return { periodsNeeded: k.classPeriods, owned, orderBy: owned ? null : addDays(weekStart, -k.leadTimeDays) };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Checks one week's kit against the rules, given what else is on the schedule. Returns a plain-language flag, or null
 * when the kit may stay. Order: catalog, kits per week, periods, repeats, prerequisites, lead time.
 */
export function checkWeek(w: WeekSlot, placed: readonly Placed[], ctx: RuleContext): string | null {
  if (!w.kitId) return null;
  const id = normKitId(w.kitId);
  const k = ctx.catalog.get(id);
  if (!k) return `${id} isn't a kit in the catalog.`;
  if (k.status !== "active") return `${id} has been retired from the catalog.`;
  const others = placed.filter((p) => !(p.weekStart === w.weekStart && p.slot === w.slot));
  const sameWeek = others.filter((p) => p.weekStart === w.weekStart).length;
  if (w.slot >= ctx.kitsPerWeek || sameWeek >= ctx.kitsPerWeek) return `This week already has ${plural(ctx.kitsPerWeek, "kit")}, the most your plan allows.`;
  if (k.classPeriods > w.teachingDays) return `${id} needs ${plural(k.classPeriods, "class period")}, and this week has ${plural(w.teachingDays, "teaching day")}.`;
  if (!ctx.allowRepeats) {
    const dup = others.find((p) => normKitId(p.kitId) === id);
    if (dup) return `${id} is already scheduled for the week of ${dup.weekStart}.`;
  }
  for (const pre of k.prerequisites.map(normKitId)) {
    if (ctx.owned.has(pre)) continue; // already owned (and so already done, or at hand)
    if (!others.some((p) => normKitId(p.kitId) === pre && p.weekStart < w.weekStart)) return `${id} needs ${pre} first. Schedule ${pre} in an earlier week.`;
  }
  // Lead time only matters for weeks still to come (accepting a past week just records what was taught).
  const { owned, orderBy } = kitFacts(id, w.weekStart, ctx);
  if (!owned && orderBy && orderBy < ctx.today && w.weekStart >= ctx.today) return `${id} can't arrive in time: it had to be ordered by ${orderBy}.`;
  return null;
}

export type Confidence = "high" | "medium" | "low";
export const asConfidence = (v: unknown): Confidence | null => (v === "high" || v === "medium" || v === "low" ? v : null);

/** A proposed week. fixed = locked or past: kept as is, and only used as context for the others. */
export type Proposal = WeekSlot & { fitReason: string | null; confidence: Confidence | null; fixed?: boolean };

export type CheckedWeek = {
  weekStart: string;
  slot: number;
  kitId: string | null;
  fitReason: string | null;
  confidence: Confidence | null;
  periodsNeeded: number | null;
  owned: boolean | null;
  orderBy: string | null;
  state: "proposed" | "flagged";
  flag: string | null;
};

export const NO_KIT = "No kit fits this week.";
export const NO_DAYS = "No teaching days this week.";

/**
 * Validates a whole schedule in week order. Fixed weeks are context only and are left out of the result, which lists
 * the non-fixed weeks. Each non-fixed week is checked against the fixed weeks and the weeks kept before it, so the
 * first of two repeats stays and the second is flagged.
 */
export function validateSchedule(proposals: readonly Proposal[], ctx: RuleContext): CheckedWeek[] {
  const ordered = [...proposals].sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.slot - b.slot);
  const placed: Placed[] = ordered.filter((p) => p.fixed && p.kitId).map((p) => ({ weekStart: p.weekStart, slot: p.slot, kitId: normKitId(p.kitId!) }));
  const out: CheckedWeek[] = [];
  for (const p of ordered) {
    if (p.fixed) continue;
    if (!p.kitId) {
      out.push({ weekStart: p.weekStart, slot: p.slot, kitId: null, fitReason: p.fitReason || (p.teachingDays > 0 ? NO_KIT : NO_DAYS), confidence: null, periodsNeeded: null, owned: null, orderBy: null, state: "proposed", flag: null });
      continue;
    }
    const id = normKitId(p.kitId);
    const flag = checkWeek({ ...p, kitId: id }, placed, ctx);
    if (flag) {
      out.push({ weekStart: p.weekStart, slot: p.slot, kitId: null, fitReason: null, confidence: null, periodsNeeded: null, owned: null, orderBy: null, state: "flagged", flag });
      continue;
    }
    placed.push({ weekStart: p.weekStart, slot: p.slot, kitId: id });
    out.push({ weekStart: p.weekStart, slot: p.slot, kitId: id, fitReason: p.fitReason, confidence: p.confidence, ...kitFacts(id, p.weekStart, ctx), state: "proposed", flag: null });
  }
  return out;
}

/** Owned kits first, then the rest, each group in the given (relevance) order. */
export function rankCandidates(kitIds: readonly string[], owned: ReadonlySet<string>): string[] {
  const ids = [...new Set(kitIds.map(normKitId))];
  return [...ids.filter((id) => owned.has(id)), ...ids.filter((id) => !owned.has(id))];
}

/**
 * The local stand-in's matcher: for each open week and slot, the best-ranked candidate that passes every rule given
 * what is already placed. Weeks with no passing candidate get kit_id null and a fit_reason, never a weak match.
 */
export function pickLocal(
  weeks: readonly (WeekSlot & { fixed?: boolean })[],
  candidates: ReadonlyMap<string, { kitId: string; reason: string; confidence: Confidence }[]>,
  ctx: RuleContext,
): Proposal[] {
  const ordered = [...weeks].sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.slot - b.slot);
  const placed: Placed[] = ordered.filter((w) => w.fixed && w.kitId).map((w) => ({ weekStart: w.weekStart, slot: w.slot, kitId: normKitId(w.kitId!) }));
  const out: Proposal[] = [];
  for (const w of ordered) {
    if (w.fixed) {
      out.push({ ...w, fitReason: null, confidence: null, fixed: true });
      continue;
    }
    const list = candidates.get(w.weekStart) ?? [];
    const byId = new Map(list.map((c) => [normKitId(c.kitId), c]));
    let chosen: Proposal | null = null;
    let closest: string | null = null; // why the best candidate couldn't be used, for the teacher
    if (w.teachingDays > 0) {
      for (const id of rankCandidates(list.map((c) => c.kitId), ctx.owned)) {
        const flag = checkWeek({ ...w, kitId: id }, placed, ctx);
        if (flag) {
          closest ??= flag;
          continue;
        }
        const c = byId.get(id)!;
        chosen = { ...w, kitId: id, fitReason: c.reason, confidence: c.confidence };
        break;
      }
    }
    if (chosen) placed.push({ weekStart: w.weekStart, slot: w.slot, kitId: chosen.kitId! });
    out.push(chosen ?? { ...w, kitId: null, fitReason: w.teachingDays > 0 ? (closest ? `${NO_KIT} ${closest}` : NO_KIT) : NO_DAYS, confidence: null });
  }
  return out;
}

/** Kits a class needs at once: enough groups for every student. Unknown sizes count as one kit. */
export function kitsNeeded(classSize: number | null, groupSize: number | null, unitsPerKit: number | null) {
  if (!classSize || !groupSize || !unitsPerKit || groupSize <= 0 || unitsPerKit <= 0) return 1;
  return Math.max(1, Math.ceil(classSize / (groupSize * unitsPerKit)));
}
