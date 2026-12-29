import "server-only";
import { and, eq, inArray, isNull, or, gt } from "drizzle-orm";
import { db } from "@/db";
import { coveringOrgIds } from "@/lib/access";
import { curieKitCatalog, entitlements } from "@/db/schema";
import type { GeminiFunction } from "./providers";
import { brand } from "@/config/brand";

/*
 * The kit catalog as the Integrator sees it (plan: "Kit catalog"). The model reads it only through the two tools
 * below, and every kit_id it returns is checked here before anyone sees it: a kit_id that isn't an active row is
 * dropped, so the model can't invent a kit.
 */

export type CatalogKit = typeof curieKitCatalog.$inferSelect;
export type KitCard = Pick<CatalogKit, "kitId" | "name" | "summary" | "subject" | "course" | "ngssPe" | "topics" | "classPeriods" | "groupSize" | "unitsPerKit" | "prerequisites" | "safetyLevel" | "safetyNotes" | "onlineLabUrl" | "teacherGuideUrl" | "leadTimeDays">;

export const SEARCH_LIMIT = 10;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type KitQuery = { ngss_pe?: string[] | string; topics?: string[] | string; class_periods?: number; subject?: string };

/** Model-supplied lists may hold numbers or junk: keep only the strings. */
const strs = (x: unknown): string[] => [x ?? []].flat().filter((s): s is string => typeof s === "string");

/** Score a kit against a query: standards first, then topics/keywords, then name and summary words. */
export function scoreKit(k: Pick<CatalogKit, "ngssPe" | "topics" | "keywords" | "name" | "summary" | "subject" | "classPeriods">, q: KitQuery) {
  const pes = strs(q.ngss_pe).map((s) => s.trim().toUpperCase()).filter(Boolean);
  const topics = strs(q.topics).flatMap((t) => norm(t).split(" ")).filter((w) => w.length >= 3);
  if (typeof q.subject === "string" && q.subject && norm(k.subject) !== norm(q.subject)) return 0;
  if (typeof q.class_periods === "number" && q.class_periods > 0 && k.classPeriods > q.class_periods) return 0;
  let s = 0;
  const kitPes = k.ngssPe.map((p) => p.toUpperCase());
  for (const p of pes) if (kitPes.includes(p)) s += 10;
  const bag = new Set([...k.topics, ...k.keywords].flatMap((t) => norm(t).split(" ")));
  const text = norm(`${k.name} ${k.summary}`);
  for (const w of topics) {
    if (bag.has(w)) s += 3;
    else if (text.includes(w)) s += 1;
  }
  return s;
}

/** search_kits: up to 10 active kits that fit, best first. Kits with no match at all are not returned. */
export async function searchKits(q: KitQuery): Promise<KitCard[]> {
  const d = await db();
  const rows = await d.select().from(curieKitCatalog).where(eq(curieKitCatalog.status, "active"));
  return rows
    .map((k) => ({ k, s: scoreKit(k, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.k.kitId.localeCompare(b.k.kitId))
    .slice(0, SEARCH_LIMIT)
    .map(({ k }) => toCard(k));
}

/** get_kit: one full record, or null if it doesn't exist or is retired. */
export async function getKit(kitId: string): Promise<KitCard | null> {
  const d = await db();
  const [k] = await d.select().from(curieKitCatalog).where(and(eq(curieKitCatalog.kitId, kitId.trim().toUpperCase()), eq(curieKitCatalog.status, "active")));
  return k ? toCard(k) : null;
}

/** The server-side check: which of these ids are active catalog kits. Everything else is dropped by callers. */
export async function validKitIds(ids: (string | null | undefined)[]): Promise<Set<string>> {
  const clean = [...new Set(ids.filter((x): x is string => !!x).map((x) => x.trim().toUpperCase()))];
  if (!clean.length) return new Set();
  const d = await db();
  const rows = await d.select({ id: curieKitCatalog.kitId }).from(curieKitCatalog).where(and(inArray(curieKitCatalog.kitId, clean), eq(curieKitCatalog.status, "active")));
  return new Set(rows.map((r) => r.id));
}

/** Full rows for validation of hard rules (periods, prerequisites, lead time). */
export async function catalogRows(ids: string[]) {
  if (!ids.length) return new Map<string, CatalogKit>();
  const d = await db();
  const rows = await d.select().from(curieKitCatalog).where(inArray(curieKitCatalog.kitId, ids));
  return new Map(rows.map((r) => [r.kitId, r]));
}

/** Catalog kit_ids the school already owns (an active kit entitlement on the linked platform kit). */
export async function ownedKitIds(orgId: string | null, now = new Date()): Promise<Set<string>> {
  // The school and its district: a district-wide kit counts as owned by each of its schools.
  const orgIds = await coveringOrgIds(orgId);
  if (!orgIds.length) return new Set();
  const d = await db();
  const rows = await d
    .select({ kitId: curieKitCatalog.kitId })
    .from(entitlements)
    .innerJoin(curieKitCatalog, eq(curieKitCatalog.kitRef, entitlements.kitId))
    .where(and(inArray(entitlements.orgId, orgIds), isNull(entitlements.teacherId), eq(entitlements.kind, "kit"), isNull(entitlements.revokedAt), or(isNull(entitlements.endsAt), gt(entitlements.endsAt, now))));
  return new Set(rows.map((r) => r.kitId));
}

function toCard(k: CatalogKit): KitCard {
  return { kitId: k.kitId, name: k.name, summary: k.summary, subject: k.subject, course: k.course, ngssPe: k.ngssPe, topics: k.topics, classPeriods: k.classPeriods, groupSize: k.groupSize, unitsPerKit: k.unitsPerKit, prerequisites: k.prerequisites, safetyLevel: k.safetyLevel, safetyNotes: k.safetyNotes, onlineLabUrl: k.onlineLabUrl, teacherGuideUrl: k.teacherGuideUrl, leadTimeDays: k.leadTimeDays };
}

/** The two tools Gemini gets (lookup and planner roles). The Tutor and question roles get no catalog tools. */
export const CATALOG_TOOLS: GeminiFunction[] = [
  {
    name: "search_kits",
    description: `Search the ${brand.shortName} kit catalog. Returns up to 10 active kits that match, best first. Only kit_ids returned by this tool or get_kit exist.`,
    parameters: {
      type: "object",
      properties: {
        ngss_pe: { type: "array", items: { type: "string" }, description: "NGSS performance expectations, e.g. HS-PS1-5" },
        topics: { type: "array", items: { type: "string" }, description: "Topics or keywords from the lesson" },
        class_periods: { type: "integer", description: "Most class periods available" },
        subject: { type: "string", description: "e.g. Chemistry" },
      },
    },
  },
  {
    name: "get_kit",
    description: "Get one kit's full catalog record by kit_id.",
    parameters: { type: "object", properties: { kit_id: { type: "string" } }, required: ["kit_id"] },
  },
];

/** Runs one tool call from the model. Unknown tools return an error object (never throw into the model loop). */
export async function runCatalogTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (name === "search_kits") return { kits: await searchKits(args as KitQuery) };
  if (name === "get_kit") {
    const k = await getKit(String(args.kit_id ?? ""));
    return k ? { kit: k } : { error: "no such kit_id" };
  }
  return { error: `unknown tool ${name}` };
}
