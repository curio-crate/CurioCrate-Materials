import "server-only";

/*
 * Curie.AI role configuration: one key and one model per role (docs/curie-ai/plan.pdf, "Keys and models per role").
 * Keys are read from the server's environment only (.env locally, Vercel's encrypted env vars in production). Nothing
 * in this file is ever sent to the browser, and no route returns a key or a key's prefix.
 *
 * A role runs "live" only when its key and model are set AND its compliance gate is clear. Otherwise it runs the
 * "local" rule-based stand-in (the repo-wide rule: every service works with its keys missing, so dev and CI run).
 */

export const CURIE_ROLES = ["lookup", "planner", "tutor", "questions"] as const;
export type CurieRole = (typeof CURIE_ROLES)[number];
export type Provider = "gemini" | "nvidia";

export const ROLE_INFO: Record<CurieRole, { label: string; provider: Provider; keyVar: string; modelVar: string; baseUrlVar: string }> = {
  lookup: { label: "Teacher Integrator: lesson lookups", provider: "gemini", keyVar: "CURIE_KEY_LOOKUP", modelVar: "CURIE_MODEL_LOOKUP", baseUrlVar: "CURIE_GEMINI_BASE_URL" },
  planner: { label: "Teacher Integrator: year planner", provider: "gemini", keyVar: "CURIE_KEY_PLANNER", modelVar: "CURIE_MODEL_PLANNER", baseUrlVar: "CURIE_GEMINI_BASE_URL" },
  tutor: { label: "Student Tutor", provider: "nvidia", keyVar: "CURIE_KEY_TUTOR", modelVar: "CURIE_MODEL_TUTOR", baseUrlVar: "CURIE_NVIDIA_TUTOR_BASE_URL" },
  questions: { label: "Home screen questions (nightly batch)", provider: "nvidia", keyVar: "CURIE_KEY_QUESTIONS", modelVar: "CURIE_MODEL_QUESTIONS", baseUrlVar: "CURIE_NVIDIA_QUESTIONS_BASE_URL" },
};

const DEFAULT_BASE: Record<Provider, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  nvidia: "https://integrate.api.nvidia.com/v1",
};

const v = (name: string) => {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
};
const num = (name: string, fallback: number) => {
  const n = Number(v(name));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** The live site (or REQUIRE_CLOUD=1): stricter rules for which providers may run. */
export const isProductionSite = () => v("VERCEL_ENV") === "production" || v("REQUIRE_CLOUD") === "1";

export type RoleConfig = { role: CurieRole; provider: Provider; key: string; model: string; baseUrl: string; keyVar: string };

/**
 * Why a role can't run live, or null when it can. Checked on every call, so changing an env var and redeploying
 * (or flipping CURIE_ROLES_DISABLED) takes effect at once.
 */
export function liveBlocker(role: CurieRole): string | null {
  const info = ROLE_INFO[role];
  if (!v(info.keyVar)) return `${info.keyVar} is not set`;
  if (!v(info.modelVar)) return `${info.modelVar} is not set`;
  const model = v(info.modelVar)!;
  // The Gemini terms bar "Preview" services from production use; keep to stable models.
  if (info.provider === "gemini" && isProductionSite() && /preview|experimental|-exp\b/i.test(model)) return `${info.modelVar} is a preview model; production needs a stable model`;
  if (info.provider === "gemini" && isProductionSite() && v("CURIE_GOOGLE_AGE_CLEARANCE") !== "on_file") {
    // Google's Gemini API terms forbid apps "likely to be accessed by" under-18s; the plan's phase 1 gate.
    return "Google's under-18 clause is not cleared (set CURIE_GOOGLE_AGE_CLEARANCE=on_file only once Google's written answer is on file)";
  }
  if (info.provider === "nvidia" && isProductionSite()) {
    const route = v("CURIE_NVIDIA_ROUTE");
    // build.nvidia.com's hosted API is for prototyping; serving real end users needs a production route.
    if (!route || !["ai_enterprise", "partner", "self_hosted"].includes(route)) return "CURIE_NVIDIA_ROUTE must be ai_enterprise, partner or self_hosted on the live site";
  }
  return null;
}

/** The role's live configuration, or null (run the local stand-in). Server-only: never return this from a route. */
export function roleConfig(role: CurieRole): RoleConfig | null {
  if (liveBlocker(role)) return null;
  const info = ROLE_INFO[role];
  return { role, provider: info.provider, key: v(info.keyVar)!, model: v(info.modelVar)!, baseUrl: (v(info.baseUrlVar) ?? DEFAULT_BASE[info.provider]).replace(/\/+$/, ""), keyVar: info.keyVar };
}

/** Roles switched off by environment (CURIE_ROLES_DISABLED=tutor,questions). The Studio switch is in the database. */
export function envDisabledRoles(): Set<CurieRole> {
  const list = (v("CURIE_ROLES_DISABLED") ?? "").split(",").map((s) => s.trim().toLowerCase());
  return new Set(CURIE_ROLES.filter((r) => list.includes(r) || list.includes("all")));
}

/** Quotas (plan: "Cost and rate-limit controls"). Counted from curie_ai_calls. 0 = no cap. */
export const quotas = {
  /** Model calls per teacher per day, per role. */
  teacherDaily: (role: CurieRole) => num(role === "planner" ? "CURIE_TEACHER_DAILY_PLANNER" : "CURIE_TEACHER_DAILY_LOOKUP", role === "planner" ? 40 : 100),
  /** Tutor messages per learner per day when the class has no setting of its own. */
  tutorDailyEach: () => num("CURIE_TUTOR_DAILY_EACH", 30),
  /** All model calls for one school in a calendar month. */
  schoolMonthly: () => num("CURIE_SCHOOL_MONTHLY_CAP", 20000),
};

/** Provider request timeout (ms). */
export const timeoutMs = () => num("CURIE_TIMEOUT_MS", 30000);

/** For Studio's status page: which roles are live, and why not. Never includes keys. */
export function roleStatus() {
  const off = envDisabledRoles();
  return CURIE_ROLES.map((role) => {
    const info = ROLE_INFO[role];
    const blocker = liveBlocker(role);
    return { role, label: info.label, provider: info.provider, keyVar: info.keyVar, keySet: !!v(info.keyVar), model: v(info.modelVar) ?? null, mode: off.has(role) ? "off" : blocker ? "local" : "live", detail: off.has(role) ? "Switched off by CURIE_ROLES_DISABLED" : blocker ?? "Live" } as const;
  });
}
