import "server-only";
import { timeoutMs, type RoleConfig } from "./config";

/*
 * Thin REST clients for the two providers. No SDKs: one fetch each, so the key only ever travels in a server-side
 * request header, and tests swap the transport with setTransportForTests().
 *
 * Gemini: generateContent (ai.google.dev/api/generate-content), key in x-goog-api-key, function calling via
 * tools.functionDeclarations, structured output via generationConfig.responseMimeType + responseSchema.
 * NVIDIA: OpenAI-compatible chat completions (NIM, hosted or self-hosted), key as a Bearer token.
 */

type Transport = (url: string, init: RequestInit) => Promise<Response>;
let transport: Transport = (url, init) => fetch(url, init);
/** Tests only: replace the network. Pass null to restore fetch. */
export function setTransportForTests(t: Transport | null) {
  transport = t ?? ((url, init) => fetch(url, init));
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

async function post(url: string, headers: Record<string, string>, body: unknown, secret: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs());
  // Error text is logged and metered: a provider or proxy that echoes the credential back must not put it there.
  const redact = (s: string) => (secret ? s.split(secret).join("[key]") : s);
  try {
    const res = await transport(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const text = await res.text();
    // Never echo the provider's body into errors verbatim beyond a short prefix (it can quote the request).
    if (!res.ok) throw new ProviderError(`provider ${res.status}: ${redact(text).slice(0, 200)}`, res.status);
    return JSON.parse(text) as unknown;
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw new ProviderError(e instanceof Error && e.name === "AbortError" ? "provider timeout" : `provider unreachable: ${redact(e instanceof Error ? e.message : String(e))}`, null);
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- Gemini

export type GeminiPart = { text: string } | { functionCall: { name: string; args: Record<string, unknown> } } | { functionResponse: { name: string; response: Record<string, unknown> } } | { inlineData: { mimeType: string; data: string } };
export type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };
export type GeminiFunction = { name: string; description: string; parameters: Record<string, unknown> };

export type GeminiRequest = {
  system: string;
  contents: GeminiContent[];
  tools?: GeminiFunction[];
  /** OpenAPI-subset schema; makes the reply JSON. Don't combine with tools in the same call. */
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
};
export type GeminiResult = { text: string; functionCalls: { name: string; args: Record<string, unknown> }[]; content: GeminiContent; inputTokens: number; outputTokens: number; finishReason: string | null };

export async function geminiGenerate(cfg: RoleConfig, req: GeminiRequest): Promise<GeminiResult> {
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: req.contents,
    generationConfig: {
      temperature: req.temperature ?? 0.2,
      maxOutputTokens: req.maxOutputTokens ?? 2048,
      ...(req.responseSchema ? { responseMimeType: "application/json", responseSchema: req.responseSchema } : {}),
    },
  };
  if (req.tools?.length) body.tools = [{ functionDeclarations: req.tools }];
  const raw = (await post(`${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent`, { "x-goog-api-key": cfg.key }, body, cfg.key)) as {
    candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    promptFeedback?: { blockReason?: string };
  };
  if (raw.promptFeedback?.blockReason) throw new ProviderError(`blocked: ${raw.promptFeedback.blockReason}`, 200);
  const cand = raw.candidates?.[0];
  const parts = cand?.content?.parts ?? [];
  return {
    text: parts.map((p) => ("text" in p ? p.text : "")).join(""),
    functionCalls: parts.flatMap((p) => ("functionCall" in p ? [{ name: p.functionCall.name, args: p.functionCall.args ?? {} }] : [])),
    content: { role: "model", parts },
    inputTokens: raw.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: raw.usageMetadata?.candidatesTokenCount ?? 0,
    finishReason: cand?.finishReason ?? null,
  };
}

// ---------------------------------------------------------------- NVIDIA (OpenAI-compatible)

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type NvidiaRequest = { messages: ChatMessage[]; temperature?: number; maxTokens?: number; json?: boolean; user?: string };
export type NvidiaResult = { text: string; inputTokens: number; outputTokens: number; finishReason: string | null };

/** Reasoning models put their chain of thought in <think> tags; learners never see it. */
// Closed blocks, a reply that starts mid-thought (only the closing tag), and a block cut off before it closed.
export const stripThinking = (s: string) => s.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^[\s\S]*<\/think>/i, "").replace(/<think>[\s\S]*$/i, "").trim();

export async function nvidiaChat(cfg: RoleConfig, req: NvidiaRequest): Promise<NvidiaResult> {
  const body: Record<string, unknown> = { model: cfg.model, messages: req.messages, temperature: req.temperature ?? 0.3, max_tokens: req.maxTokens ?? 1024, stream: false };
  if (req.json) body.response_format = { type: "json_object" };
  if (req.user) body.user = req.user; // the anonymous id only
  const raw = (await post(`${cfg.baseUrl}/chat/completions`, { Authorization: `Bearer ${cfg.key}` }, body, cfg.key)) as {
    choices?: { message?: { content?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const c = raw.choices?.[0];
  return { text: stripThinking(c?.message?.content ?? ""), inputTokens: raw.usage?.prompt_tokens ?? 0, outputTokens: raw.usage?.completion_tokens ?? 0, finishReason: c?.finish_reason ?? null };
}
