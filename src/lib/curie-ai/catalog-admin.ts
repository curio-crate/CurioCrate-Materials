import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { curieAiSwitches, curieKitCatalog, kits } from "@/db/schema";
import { can } from "@/lib/auth/roles";
import { studioAudit, type StudioActor } from "@/lib/studio-audit";
import { CURIE_ROLES, type CurieRole } from "./config";

/*
 * Studio's side of Curie.AI (docs/curie-ai/plan.pdf, "Kit catalog" and "Kill switches"): the kit catalog editor
 * (Studio permission "kits") and the per-role kill switches (permission "security", Admins only). Every change writes
 * an audit_log row. Catalog rows are never deleted: retiring sets status=retired, and the Integrator only ever reads
 * active rows, so a retired kit is never recommended again but old year plans that cite it still resolve.
 */

export type CatalogRow = typeof curieKitCatalog.$inferSelect;
export const CATALOG_STATUSES = ["active", "draft", "retired"] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];

export const KIT_ID_RE = /^[A-Z]{2,5}-\d{3}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a create or update may carry. Lists may be arrays or comma/newline-separated text (form fields). */
export type CatalogInput = {
  kitId?: unknown;
  kitRef?: unknown;
  name?: unknown;
  summary?: unknown;
  subject?: unknown;
  course?: unknown;
  ngssPe?: unknown;
  topics?: unknown;
  keywords?: unknown;
  classPeriods?: unknown;
  groupSize?: unknown;
  unitsPerKit?: unknown;
  prerequisites?: unknown;
  safetyLevel?: unknown;
  safetyNotes?: unknown;
  onlineLabUrl?: unknown;
  teacherGuideUrl?: unknown;
  leadTimeDays?: unknown;
  status?: unknown;
};

/** The editable fields, in the shape the table stores them. */
export type CatalogFields = Omit<CatalogRow, "createdAt" | "updatedAt" | "updatedBy">;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; field?: string; notFound?: true };

class Invalid extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

const text = (v: unknown, field: string, max: number, required = false) => {
  const s = v == null ? "" : String(v).trim();
  if (required && !s) throw new Invalid(field, `${field} is required.`);
  if (s.length > max) throw new Invalid(field, `${field} is too long (at most ${max} characters).`);
  return s;
};

const list = (v: unknown, field: string, maxItems = 40, maxLen = 120): string[] => {
  const raw = Array.isArray(v) ? v.map((x) => String(x ?? "")) : v == null ? [] : String(v).split(/[,\n]/);
  const out = [...new Set(raw.map((s) => s.trim()).filter(Boolean))];
  if (out.length > maxItems) throw new Invalid(field, `${field} has too many entries (at most ${maxItems}).`);
  if (out.some((s) => s.length > maxLen)) throw new Invalid(field, `An entry in ${field} is too long.`);
  return out;
};

/** A whole number ≥ 0. Empty means null when the column allows it, else an error. */
const int = (v: unknown, field: string, nullable: boolean, max = 10000): number | null => {
  if (v == null || (typeof v === "string" && v.trim() === "")) {
    if (nullable) return null;
    throw new Invalid(field, `${field} is required.`);
  }
  const n = typeof v === "number" ? v : Number(String(v).trim());
  if (!Number.isInteger(n) || n < 0) throw new Invalid(field, `${field} must be a whole number, 0 or more.`);
  if (n > max) throw new Invalid(field, `${field} is too large.`);
  return n;
};

const httpsUrl = (v: unknown, field: string): string | null => {
  const s = v == null ? "" : String(v).trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new Invalid(field, `${field} must be a full https:// link.`);
  }
  if (u.protocol !== "https:" || !u.hostname || u.username || u.password) throw new Invalid(field, `${field} must be an https:// link.`);
  if (s.length > 500) throw new Invalid(field, `${field} is too long.`);
  return u.toString();
};

/** Normalises a kit_id the way the model, the editor and the catalog all compare it. */
export const normalizeKitId = (v: unknown) => String(v ?? "").trim().toUpperCase();

/**
 * Pure validation of a full record. knownIds = every kit_id already in the catalog (any status), for the
 * prerequisite check; platformKitIds = ids of platform kits a row may link to.
 */
export function validateCatalog(input: CatalogInput, ctx: { knownIds: ReadonlySet<string>; platformKitIds: ReadonlySet<string> }): Result<CatalogFields> {
  try {
    const kitId = normalizeKitId(input.kitId);
    if (!KIT_ID_RE.test(kitId)) throw new Invalid("kitId", "kit_id must look like CHEM-014: 2 to 5 letters, a dash, 3 digits.");
    const kitRefRaw = input.kitRef == null ? "" : String(input.kitRef).trim();
    if (kitRefRaw && (!UUID_RE.test(kitRefRaw) || !ctx.platformKitIds.has(kitRefRaw))) throw new Invalid("kitRef", "Linked kit is not a kit on the platform.");
    const ngssPe = list(input.ngssPe, "ngssPe").map((s) => s.toUpperCase());
    if (ngssPe.some((p) => !/^(K|\d{1,2}|MS|HS|K-2|3-5)-[A-Z]{2,4}\d{0,2}-\d{1,2}$/.test(p))) throw new Invalid("ngssPe", "Standards must be NGSS performance expectations like HS-PS1-5.");
    const prerequisites = list(input.prerequisites, "prerequisites", 20, 12).map(normalizeKitId);
    for (const p of prerequisites) {
      if (p === kitId) throw new Invalid("prerequisites", "A kit can't be its own prerequisite.");
      if (!KIT_ID_RE.test(p) || !ctx.knownIds.has(p)) throw new Invalid("prerequisites", `Prerequisite ${p} is not a kit_id in the catalog.`);
    }
    const status = input.status == null || input.status === "" ? "active" : String(input.status).trim().toLowerCase();
    if (!(CATALOG_STATUSES as readonly string[]).includes(status)) throw new Invalid("status", "Status must be active, draft or retired.");
    return {
      ok: true,
      value: {
        kitId,
        kitRef: kitRefRaw || null,
        name: text(input.name, "name", 120, true),
        summary: text(input.summary, "summary", 1000),
        subject: text(input.subject, "subject", 60, true),
        course: text(input.course, "course", 120),
        ngssPe,
        topics: list(input.topics, "topics"),
        keywords: list(input.keywords, "keywords"),
        classPeriods: int(input.classPeriods, "classPeriods", false, 200)!,
        groupSize: int(input.groupSize, "groupSize", true, 100),
        unitsPerKit: int(input.unitsPerKit, "unitsPerKit", true, 1000),
        prerequisites,
        safetyLevel: text(input.safetyLevel, "safetyLevel", 120),
        safetyNotes: text(input.safetyNotes, "safetyNotes", 2000),
        onlineLabUrl: httpsUrl(input.onlineLabUrl, "onlineLabUrl"),
        teacherGuideUrl: httpsUrl(input.teacherGuideUrl, "teacherGuideUrl"),
        leadTimeDays: int(input.leadTimeDays, "leadTimeDays", false, 365)!,
        status,
      },
    };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message, field: e.field };
    throw e;
  }
}

async function context() {
  const d = await db();
  const [ids, platform] = await Promise.all([d.select({ id: curieKitCatalog.kitId }).from(curieKitCatalog), d.select({ id: kits.id }).from(kits)]);
  return { knownIds: new Set(ids.map((r) => r.id)), platformKitIds: new Set(platform.map((r) => r.id)) };
}

const forbidden = { ok: false as const, error: "Your Studio role can't edit the kit catalog." };

/** Every catalog row (all statuses), active first, then by kit_id. */
export async function listCatalog(opts: { status?: CatalogStatus } = {}) {
  const d = await db();
  const rows = await d
    .select()
    .from(curieKitCatalog)
    .where(opts.status ? eq(curieKitCatalog.status, opts.status) : undefined)
    .orderBy(asc(curieKitCatalog.kitId));
  const order: Record<string, number> = { active: 0, draft: 1, retired: 2 };
  return rows.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
}

export async function getCatalogRow(kitId: string): Promise<CatalogRow | null> {
  const d = await db();
  const [row] = await d.select().from(curieKitCatalog).where(eq(curieKitCatalog.kitId, normalizeKitId(kitId)));
  return row ?? null;
}

/** Platform kits a catalog row can link to (for "the school already owns this"). */
export async function platformKits() {
  const d = await db();
  return d.select({ id: kits.id, name: kits.name, slug: kits.slug }).from(kits).orderBy(asc(kits.name));
}

export async function createCatalogKit(actor: StudioActor, input: CatalogInput): Promise<Result<CatalogRow>> {
  if (!can(actor.role, "kits")) return forbidden;
  const ctx = await context();
  const v = validateCatalog(input, ctx);
  if (!v.ok) return v;
  if (ctx.knownIds.has(v.value.kitId)) return { ok: false, error: `${v.value.kitId} is already in the catalog.`, field: "kitId" };
  const d = await db();
  const [row] = await d
    .insert(curieKitCatalog)
    .values({ ...v.value, updatedBy: actor.email })
    .onConflictDoNothing({ target: curieKitCatalog.kitId })
    .returning();
  if (!row) return { ok: false, error: `${v.value.kitId} is already in the catalog.`, field: "kitId" };
  await studioAudit(actor, "curie_catalog.create", "curie_kit", row.kitId, { name: row.name, subject: row.subject, status: row.status });
  return { ok: true, value: row };
}

const FIELDS = ["kitRef", "name", "summary", "subject", "course", "ngssPe", "topics", "keywords", "classPeriods", "groupSize", "unitsPerKit", "prerequisites", "safetyLevel", "safetyNotes", "onlineLabUrl", "teacherGuideUrl", "leadTimeDays", "status"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Updates the given fields of one row (fields left out keep their value). kit_id never changes: year plans and the
 * question cache cite it. Setting status to retired is the same as retireCatalogKit.
 */
export async function updateCatalogKit(actor: StudioActor, kitId: string, patch: CatalogInput): Promise<Result<CatalogRow>> {
  if (!can(actor.role, "kits")) return forbidden;
  const current = await getCatalogRow(kitId);
  if (!current) return { ok: false, error: "No such kit_id in the catalog.", field: "kitId", notFound: true };
  if (patch.kitId != null && normalizeKitId(patch.kitId) !== current.kitId) return { ok: false, error: "A kit_id can't be changed. Retire this kit and add a new one.", field: "kitId" };
  const merged: CatalogInput = { ...current };
  for (const f of FIELDS) if (patch[f] !== undefined) merged[f] = patch[f];
  merged.kitId = current.kitId;
  const v = validateCatalog(merged, await context());
  if (!v.ok) return v;
  const changed = FIELDS.filter((f) => !same(v.value[f], current[f]));
  if (!changed.length) return { ok: true, value: current };
  const d = await db();
  const set = Object.fromEntries(changed.map((f) => [f, v.value[f]])) as Partial<CatalogFields>;
  const [row] = await d
    .update(curieKitCatalog)
    .set({ ...set, updatedBy: actor.email, updatedAt: new Date() })
    .where(eq(curieKitCatalog.kitId, current.kitId))
    .returning();
  const action = set.status === "retired" ? "curie_catalog.retire" : "curie_catalog.update";
  await studioAudit(actor, action, "curie_kit", row.kitId, { changed, ...(set.status ? { status: { from: current.status, to: set.status } } : {}) });
  return { ok: true, value: row };
}

/** Retires a kit (never deletes): it is never recommended again. Other kits listing it as a prerequisite keep it. */
export async function retireCatalogKit(actor: StudioActor, kitId: string): Promise<Result<CatalogRow>> {
  return updateCatalogKit(actor, kitId, { status: "retired" });
}

// ---------------------------------------------------------------- Kill switches (Admins)

export type SwitchRow = typeof curieAiSwitches.$inferSelect;

/** One entry per role: the Studio switch row, or the default (on) when there is none. */
export async function listSwitches(): Promise<{ role: CurieRole; enabled: boolean; reason: string | null; updatedBy: string | null; updatedAt: Date | null }[]> {
  const d = await db();
  const rows = await d.select().from(curieAiSwitches).where(inArray(curieAiSwitches.role, [...CURIE_ROLES]));
  const by = new Map(rows.map((r) => [r.role, r]));
  return CURIE_ROLES.map((role) => {
    const r = by.get(role);
    return { role, enabled: r?.enabled ?? true, reason: r?.reason ?? null, updatedBy: r?.updatedBy ?? null, updatedAt: r?.updatedAt ?? null };
  });
}

/**
 * Turns one role off or back on for everyone, at once (the gateway reads the row on every call). Turning a role off
 * needs a reason; both directions are audit-logged. Admins only (Studio permission "security").
 */
export async function setRoleSwitch(actor: StudioActor, role: unknown, enabled: boolean, reason: unknown): Promise<Result<SwitchRow>> {
  if (!can(actor.role, "security")) return { ok: false, error: "Only Admins can switch Curie.AI roles off or on." };
  const r = String(role ?? "").trim().toLowerCase();
  if (!(CURIE_ROLES as readonly string[]).includes(r)) return { ok: false, error: "Unknown Curie.AI role.", field: "role" };
  const why = reason == null ? "" : String(reason).trim().slice(0, 300);
  if (!enabled && why.length < 3) return { ok: false, error: "Say why you are switching it off.", field: "reason" };
  const d = await db();
  const now = new Date();
  const values = { role: r, enabled, reason: why || null, updatedBy: actor.email, updatedAt: now };
  const [row] = await d
    .insert(curieAiSwitches)
    .values(values)
    .onConflictDoUpdate({ target: curieAiSwitches.role, set: { enabled, reason: why || null, updatedBy: actor.email, updatedAt: now } })
    .returning();
  await studioAudit(actor, enabled ? "curie_ai.switch_on" : "curie_ai.switch_off", "curie_ai_role", r, { reason: why || null });
  return { ok: true, value: row };
}
