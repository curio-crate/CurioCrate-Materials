import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { curieAiCalls, curieAiOrgSettings, curieAiSwitches, organizations } from "@/db/schema";
import { json } from "@/lib/http";
import { envDisabledRoles, quotas, roleConfig, ROLE_INFO, type CurieRole } from "./config";
import { actorCan, type Actor, type Capability } from "./policy";
import { geminiGenerate, nvidiaChat, ProviderError, type GeminiPart, type GeminiRequest, type GeminiResult, type NvidiaRequest, type NvidiaResult } from "./providers";
import { scrub, type Known } from "./scrub";

/*
 * The Curie.AI gateway. Every model call goes through here, never straight to a provider:
 *   capability (account type) → kill switches (env + Studio) → district/school opt-out → quotas
 *   → scrub names/emails/IDs from every outgoing text → the role's own key and model → metering.
 * When a role has no live configuration the call returns null and the caller runs its local stand-in (still
 * metered, still under the same checks), so development and tests behave like production minus the model.
 */

export type CurieErrorCode = "forbidden" | "off" | "org_off" | "quota" | "provider";
export class CurieError extends Error {
  constructor(
    readonly code: CurieErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const STATUS: Record<CurieErrorCode, number> = { forbidden: 403, off: 503, org_off: 403, quota: 429, provider: 502 };
const MESSAGE: Record<CurieErrorCode, string> = {
  forbidden: "Curie.AI isn't available for this account.",
  off: "Curie.AI is switched off right now.",
  org_off: "Your school or district has turned Curie.AI off.",
  quota: "You've reached today's Curie.AI limit. Try again tomorrow.",
  provider: "Curie.AI couldn't answer just now. Try again in a minute.",
};

/** Route handlers: turn a CurieError into a JSON error response (anything else is rethrown). */
export function curieErrorResponse(e: unknown) {
  if (e instanceof CurieError) return json({ error: e.code, message: MESSAGE[e.code] }, STATUS[e.code]);
  throw e;
}

/** A system actor for scheduled jobs (the nightly question batch). */
export const SYSTEM_ACTOR: Actor = { type: "staff", key: "system", orgId: null };

/** Kill switch: env (CURIE_ROLES_DISABLED) or the Studio switch row. */
export async function roleEnabled(role: CurieRole) {
  if (envDisabledRoles().has(role)) return false;
  const d = await db();
  const [row] = await d.select({ enabled: curieAiSwitches.enabled }).from(curieAiSwitches).where(eq(curieAiSwitches.role, role));
  return row?.enabled ?? true;
}

/** Districts can turn off every AI feature for their schools: checks the school and its district. */
export async function orgAiEnabled(orgId: string | null) {
  if (!orgId) return true;
  const d = await db();
  const [org] = await d.select({ parentId: organizations.parentId }).from(organizations).where(eq(organizations.id, orgId));
  const ids = [orgId, ...(org?.parentId ? [org.parentId] : [])];
  const rows = await d.select({ on: curieAiOrgSettings.aiEnabled }).from(curieAiOrgSettings).where(inArray(curieAiOrgSettings.orgId, ids));
  return rows.every((r) => r.on);
}

const startOfDay = (now: Date) => new Date(now.toISOString().slice(0, 10) + "T00:00:00Z");
const startOfMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

async function countCalls(where: ReturnType<typeof and>) {
  const d = await db();
  const [{ n }] = await d.select({ n: sql<number>`count(*)::int` }).from(curieAiCalls).where(where);
  return n;
}

/**
 * Checks everything except the model itself. Call once at the top of every Curie.AI route. Throws CurieError.
 * role = the AI role this request will use (omit for routes that only read the cache).
 */
export async function authorize(actor: Actor, cap: Capability, role?: CurieRole, now = new Date()) {
  if (!actorCan(actor, cap)) throw new CurieError("forbidden", `${actor.type} may not ${cap}`);
  if (!role) return;
  if (!(await roleEnabled(role))) throw new CurieError("off", `${role} is switched off`);
  if (!(await orgAiEnabled(actor.orgId))) throw new CurieError("org_off", "org has AI off");
  if ((actor.type === "teacher" || actor.type === "school_admin") && (role === "lookup" || role === "planner")) {
    const cap = quotas.teacherDaily(role);
    if (cap && (await countCalls(and(eq(curieAiCalls.role, role), eq(curieAiCalls.actorKey, actor.key), gte(curieAiCalls.createdAt, startOfDay(now))))) >= cap) throw new CurieError("quota", "teacher daily cap");
  }
  if (actor.orgId) {
    const cap = quotas.schoolMonthly();
    if (cap && (await countCalls(and(eq(curieAiCalls.orgId, actor.orgId), gte(curieAiCalls.createdAt, startOfMonth(now))))) >= cap) throw new CurieError("quota", "school monthly cap");
  }
}

type Meter = { role: CurieRole; actor: Actor; provider: string; model: string; mode: "live" | "local"; ok: boolean; error?: string; inputTokens?: number; outputTokens?: number; latencyMs?: number };
async function meter(m: Meter) {
  try {
    const d = await db();
    await d.insert(curieAiCalls).values({ role: m.role, provider: m.provider, model: m.model, keyName: ROLE_INFO[m.role].keyVar, accountType: m.actor.type, actorKey: m.actor.key, orgId: m.actor.orgId, mode: m.mode, ok: m.ok, error: m.error?.slice(0, 300) ?? null, inputTokens: m.inputTokens ?? 0, outputTokens: m.outputTokens ?? 0, latencyMs: m.latencyMs ?? 0 });
  } catch (e) {
    console.error("curie meter failed", e); // metering must never break the answer
  }
}

/** Callers running their local stand-in record it, so quotas and usage reports cover development too. */
export const recordLocal = (role: CurieRole, actor: Actor) => meter({ role, actor, provider: "local", model: "local", mode: "local", ok: true });

// Keep the part's other fields (e.g. a model turn's thoughtSignature, which Gemini needs back during tool calls).
const scrubPart = (p: GeminiPart, known: Known): GeminiPart => ("text" in p ? { ...p, text: scrub(p.text, known).text } : p);

/** Gemini (Integrator roles). Returns null when the role has no live configuration: run the local stand-in. */
export async function callGemini(role: "lookup" | "planner", actor: Actor, req: GeminiRequest, known: Known = {}): Promise<GeminiResult | null> {
  // Files are never sent as-is: an inline PDF or image can't be scanned for names. Extract text, then send that.
  if (req.contents.some((c) => c.parts.some((p) => "inlineData" in p))) throw new CurieError("forbidden", "inline files are not allowed; send extracted, scrubbed text");
  const cfg = roleConfig(role);
  if (!cfg) return null;
  const clean: GeminiRequest = { ...req, system: scrub(req.system, known).text, contents: req.contents.map((c) => ({ ...c, parts: c.parts.map((p) => scrubPart(p, known)) })) };
  const t0 = Date.now();
  try {
    const r = await geminiGenerate(cfg, clean);
    await meter({ role, actor, provider: "gemini", model: cfg.model, mode: "live", ok: true, inputTokens: r.inputTokens, outputTokens: r.outputTokens, latencyMs: Date.now() - t0 });
    return r;
  } catch (e) {
    await meter({ role, actor, provider: "gemini", model: cfg.model, mode: "live", ok: false, error: e instanceof Error ? e.message : String(e), latencyMs: Date.now() - t0 });
    throw new CurieError("provider", e instanceof ProviderError ? e.message : "gemini failed");
  }
}

/** NVIDIA (Tutor and question roles). Returns null when the role has no live configuration: run the local stand-in. */
export async function callNvidia(role: "tutor" | "questions", actor: Actor, req: NvidiaRequest, known: Known = {}): Promise<NvidiaResult | null> {
  const cfg = roleConfig(role);
  if (!cfg) return null;
  const clean: NvidiaRequest = { ...req, messages: req.messages.map((m) => ({ ...m, content: scrub(m.content, known).text })) };
  const t0 = Date.now();
  try {
    const r = await nvidiaChat(cfg, clean);
    await meter({ role, actor, provider: "nvidia", model: cfg.model, mode: "live", ok: true, inputTokens: r.inputTokens, outputTokens: r.outputTokens, latencyMs: Date.now() - t0 });
    return r;
  } catch (e) {
    await meter({ role, actor, provider: "nvidia", model: cfg.model, mode: "live", ok: false, error: e instanceof Error ? e.message : String(e), latencyMs: Date.now() - t0 });
    throw new CurieError("provider", e instanceof ProviderError ? e.message : "nvidia failed");
  }
}

/** Studio: usage per role / account type / school since a date (for the metering view). */
export async function usageSince(since: Date) {
  const d = await db();
  return d
    .select({ role: curieAiCalls.role, accountType: curieAiCalls.accountType, orgId: curieAiCalls.orgId, mode: curieAiCalls.mode, calls: sql<number>`count(*)::int`, failed: sql<number>`count(*) filter (where not ${curieAiCalls.ok})::int`, inputTokens: sql<number>`coalesce(sum(${curieAiCalls.inputTokens}),0)::int`, outputTokens: sql<number>`coalesce(sum(${curieAiCalls.outputTokens}),0)::int` })
    .from(curieAiCalls)
    .where(gte(curieAiCalls.createdAt, since))
    .groupBy(curieAiCalls.role, curieAiCalls.accountType, curieAiCalls.orgId, curieAiCalls.mode);
}
