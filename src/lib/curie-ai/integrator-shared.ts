import "server-only";
import { CATALOG_TOOLS, runCatalogTool } from "./catalog";
import { callGemini } from "./gateway";
import type { Actor } from "./policy";
import type { GeminiContent, GeminiPart } from "./providers";
import type { Known } from "./scrub";

/*
 * Shared pieces of the Teacher Integrator (lesson mode and the year planner): the Gemini tool loop over the kit
 * catalog, one structured-output call for the final JSON, and small text helpers. The model proposes; code checks
 * every kit_id and takes every fact (periods, safety, ownership, links) from the catalog row, never from the model.
 * Every call goes through the gateway (callGemini), which scrubs each outgoing text part with `known`.
 */

export type IntegratorRole = "lookup" | "planner";

/** Most function calls answered in one model turn; extra calls get an error response (bounded database work). */
const MAX_CALLS_PER_ROUND = 6;

const strList = (v: unknown, max: number, len: number) =>
  [v ?? []]
    .flat()
    .filter((x): x is string | number => typeof x === "string" || typeof x === "number")
    .map((x) => String(x).trim().slice(0, len))
    .filter(Boolean)
    .slice(0, max);

/** The model's tool arguments, reduced to the exact shapes the catalog tools expect (never trust their types). */
export function cleanToolArgs(name: string, args: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const a = args && typeof args === "object" ? args : {};
  if (name === "search_kits") {
    const periods = Number(a.class_periods);
    return {
      ngss_pe: strList(a.ngss_pe, 10, 20),
      topics: strList(a.topics, 15, 60),
      ...(Number.isInteger(periods) && periods > 0 && periods <= 60 ? { class_periods: periods } : {}),
      ...(typeof a.subject === "string" && a.subject.trim() ? { subject: a.subject.trim().slice(0, 40) } : {}),
    };
  }
  if (name === "get_kit") return { kit_id: typeof a.kit_id === "string" ? a.kit_id.slice(0, 40) : "" };
  return {};
}

async function answerCall(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    return await runCatalogTool(name, cleanToolArgs(name, args));
  } catch (e) {
    console.error("curie catalog tool failed", name, e instanceof Error ? e.name : "error"); // ids/codes only
    return { error: "tool failed" };
  }
}

/**
 * Lets Gemini call search_kits / get_kit until it stops calling tools or maxRounds (default 4) is reached. Returns the
 * whole conversation (the caller's turns, the model's turns and the functionResponse turns), or null when the role
 * has no live configuration (run the local stand-in). Throws CurieError from the gateway (provider, inline files).
 */
export async function geminiToolLoop(
  role: IntegratorRole,
  actor: Actor,
  opts: { system: string; contents: GeminiContent[]; known: Known; maxRounds?: number },
): Promise<{ contents: GeminiContent[]; live: boolean } | null> {
  const contents = [...opts.contents];
  const rounds = Math.max(1, Math.min(opts.maxRounds ?? 4, 8));
  for (let round = 0; round < rounds; round++) {
    const r = await callGemini(role, actor, { system: opts.system, contents, tools: CATALOG_TOOLS }, opts.known);
    if (!r) return null;
    if (r.content.parts.length) contents.push({ role: "model", parts: r.content.parts });
    if (!r.functionCalls.length) break;
    // Gemini expects one functionResponse per functionCall, in order.
    const parts: GeminiPart[] = [];
    for (const [i, fc] of r.functionCalls.entries()) {
      const response = i < MAX_CALLS_PER_ROUND ? await answerCall(fc.name, fc.args) : { error: "too many tool calls in one turn" };
      parts.push({ functionResponse: { name: fc.name, response } });
    }
    contents.push({ role: "user", parts });
  }
  return { contents, live: true };
}

/** Parses a model's JSON reply tolerantly: strips ``` fences, then falls back to the outermost {...}. */
export function parseJsonLoose(text: string): unknown {
  const t = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return undefined;
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {
      return undefined;
    }
  }
}

export const FINAL_NUDGE = "Give your final answer now, as JSON in the required format. Use only kit_ids that the catalog tools returned.";

/**
 * One structured-output call (responseSchema, no tools), then a tolerant parse and the caller's validator.
 * If the conversation ends on a model turn, a short user turn asking for the final JSON is added first.
 * Returns null when the role has no live configuration, or when the reply isn't valid (the validator said no).
 */
export async function structuredFinal<T>(
  role: IntegratorRole,
  actor: Actor,
  opts: { system: string; contents: GeminiContent[]; schema: Record<string, unknown>; known: Known; validate: (x: unknown) => T | null },
): Promise<T | null> {
  const contents = [...opts.contents];
  if (!contents.length || contents[contents.length - 1].role === "model") contents.push({ role: "user", parts: [{ text: FINAL_NUDGE }] });
  const r = await callGemini(role, actor, { system: opts.system, contents, responseSchema: opts.schema, temperature: 0.1 }, opts.known);
  if (!r) return null;
  const parsed = parseJsonLoose(r.text);
  if (parsed === undefined) return null;
  try {
    return opts.validate(parsed);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- text helpers

/** Trims and shortens to n characters (with an ellipsis when cut), collapsing whitespace. */
export function clip(s: string, n: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`;
}

// NGSS performance expectations: HS-PS1-5, MS-PS1-2, 4-PS3-2, K-PS2-1, 3-5-ETS1-1, K-2-ETS1-1.
const NGSS = /\b(K-2|3-5|HS|MS|K|[1-5])-(PS|LS|ESS|ETS)(\d{1,2})-(\d{1,2})\b/gi;

/** NGSS performance expectation codes in a text, upper-cased, in order of first appearance, no duplicates. */
export function extractNgss(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(NGSS)) out.add(`${m[1]}-${m[2]}${m[3]}-${m[4]}`.toUpperCase());
  return [...out];
}

const STOP = new Set(
  (
    "about above after again also another because been before being below between both class classes could day days does doing done down during each every first from further have having here hour hours into just lesson lessons like make many minute minutes more most much must need next only other over period periods please really same should show some something still student students such take than that their them then there these they thing things this those through time today under unit until upon very want week weeks were what when where which while will with within without would your work activity activities teacher teachers hands hand ideas idea grade name names using used able good great well also kids learn learning understand"
  ).split(" "),
);

/** The most frequent content words of a text (lower-case, 4+ letters, no stop words), for catalog matching. */
export function topicWords(text: string, max = 12): string[] {
  const counts = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []) {
    const word = w.replace(/-+$/, "");
    if (word.length < 4 || STOP.has(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([w]) => w);
}
