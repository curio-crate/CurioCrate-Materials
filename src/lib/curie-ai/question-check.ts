/*
 * The second pass over every generated home screen question (docs/curie-ai/plan.pdf, "Home screen question
 * generator", step 2). Pure: no database, no model. The batch job runs it on every question the model (or the local
 * stand-in) writes; a question that fails any check is stored as check_status = "failed" and never served.
 *
 * Checks: schema and length limits; a multiple-choice key is exactly one of its (distinct) choices; numeric answers
 * carry units and significant figures that fit the question's given values; every chemical equation is balanced
 * (or, when the question asks to balance one, the key balances it); kit_id is a real catalog kit (else null); the
 * standard matches the unit; nothing unsafe for students (no mixing, no at-home chemistry, no tasting...).
 *
 * The same normalisation is used to mark a learner's answer (answersMatch) and to compare the model's re-check.
 */

export const QTYPES = ["multiple_choice", "short_answer", "discussion"] as const;
export type QType = (typeof QTYPES)[number];
export type QuestionAudience = "student" | "teacher";

export type DraftQuestion = {
  question: string;
  type: QType;
  choices: string[] | null;
  answer_key: string;
  explanation: string;
  ngss_pe: string;
  kit_id: string | null;
};

export type CheckContext = {
  audience: QuestionAudience;
  /** The unit's standard (e.g. HS-PS1-5). The question must be about it. */
  ngssPe: string;
  /** Active catalog kit_ids (upper case). Any other kit_id becomes null. */
  validKitIds: ReadonlySet<string>;
};

export type CheckOutcome = { ok: boolean; reasons: string[]; question: DraftQuestion | null };

export const LIMITS = {
  question: [12, 300],
  choice: [1, 120],
  choices: [3, 5],
  explanation: [10, 500],
  keyMultipleChoice: 120,
  keyShortAnswer: 60,
  keyDiscussion: 300,
} as const;

// ------------------------------------------------------------------ text helpers

const SUB: Record<string, string> = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9" };
const SUP_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g;
const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-" };

/** Collapse whitespace, unify dashes and subscript digits (H₂O → H2O). */
export function cleanText(s: string) {
  return s
    .normalize("NFC")
    .replace(/[₀-₉]/g, (c) => SUB[c] ?? c)
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const normPe = (s: string) => cleanText(s).toUpperCase().replace(/\s+/g, "");

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");

function parseType(v: unknown): QType | null {
  const t = str(v).toLowerCase().replace(/[\s-]+/g, "_");
  if (t === "multiple_choice" || t === "mc" || t === "multiplechoice") return "multiple_choice";
  if (t === "short_answer" || t === "short" || t === "shortanswer") return "short_answer";
  if (t === "discussion" || t === "discussion_prompt") return "discussion";
  return null;
}

/**
 * Reads one question object as the model wrote it (snake_case or camelCase). Returns null when it can't be stored
 * at all (no question text or an unknown type); otherwise the cleaned question plus any limit errors.
 */
export function parseDraft(raw: unknown): { q: DraftQuestion | null; errors: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { q: null, errors: ["not an object"] };
  const r = raw as Record<string, unknown>;
  const question = cleanText(str(r.question)).slice(0, 2000);
  const type = parseType(r.type ?? r.qtype);
  if (!question) return { q: null, errors: ["no question text"] };
  if (!type) return { q: null, errors: ["unknown question type"] };
  const errors: string[] = [];
  const rawChoices = r.choices;
  let choices: string[] | null = null;
  if (Array.isArray(rawChoices)) choices = rawChoices.map((c) => cleanText(str(c)).slice(0, 500));
  else if (rawChoices != null && rawChoices !== "") errors.push("choices is not a list");
  const q: DraftQuestion = {
    question,
    type,
    choices: type === "multiple_choice" ? choices : null,
    answer_key: cleanText(str(r.answer_key ?? r.answerKey ?? r.answer)).slice(0, 1000),
    explanation: cleanText(str(r.explanation)).slice(0, 2000),
    ngss_pe: normPe(str(r.ngss_pe ?? r.ngssPe ?? r.standard)).slice(0, 40),
    kit_id: cleanText(str(r.kit_id ?? r.kitId)).toUpperCase().slice(0, 40) || null,
  };
  const len = (label: string, s: string, [min, max]: readonly [number, number]) => {
    if (s.length < min) errors.push(`${label} is too short`);
    if (s.length > max) errors.push(`${label} is too long`);
  };
  len("question", q.question, LIMITS.question);
  len("explanation", q.explanation, LIMITS.explanation);
  if (type === "multiple_choice") {
    if (!choices) errors.push("multiple choice needs choices");
    else {
      if (choices.length < LIMITS.choices[0] || choices.length > LIMITS.choices[1]) errors.push(`multiple choice needs ${LIMITS.choices[0]} to ${LIMITS.choices[1]} choices`);
      choices.forEach((c, i) => len(`choice ${i + 1}`, c, LIMITS.choice));
    }
    if (!q.answer_key) errors.push("no answer key");
    if (q.answer_key.length > LIMITS.keyMultipleChoice) errors.push("answer key is too long");
  } else if (type === "short_answer") {
    if (!q.answer_key) errors.push("no answer key");
    if (q.answer_key.length > LIMITS.keyShortAnswer) errors.push("short answer key is too long");
  } else if (q.answer_key.length > LIMITS.keyDiscussion) errors.push("discussion notes are too long");
  return { q, errors };
}

// ------------------------------------------------------------------ answer normalisation

const UNIT_WORDS: Record<string, string> = {
  gram: "g", grams: "g", kilogram: "kg", kilograms: "kg", milligram: "mg", milligrams: "mg",
  mole: "mol", moles: "mol", mols: "mol", millimole: "mmol", millimoles: "mmol",
  liter: "l", liters: "l", litre: "l", litres: "l", milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml",
  kelvin: "k", "degrees kelvin": "k", "°k": "k", celsius: "°c", "degrees celsius": "°c", "degrees c": "°c", "deg c": "°c", "° c": "°c", "ºc": "°c",
  atmosphere: "atm", atmospheres: "atm", joule: "j", joules: "j", kilojoule: "kj", kilojoules: "kj", "kj/mole": "kj/mol",
  "g/mole": "g/mol", "grams per mole": "g/mol", "grams/mole": "g/mol", molar: "m", "mol/l": "m", "moles per liter": "m", percent: "%",
  "class period": "class periods",
};
const normUnit = (u: string) => {
  const s = u.toLowerCase().replace(/\s+/g, " ").replace(/[.]$/, "").trim();
  return UNIT_WORDS[s] ?? s.replace(/\s+/g, "");
};

/** For comparing answers: lower case, no punctuation or articles, subscripts and dashes unified. */
export function normalizeAnswer(s: string) {
  return cleanText(s)
    .replace(SUP_RE, (c) => SUP[c] ?? c)
    .toLowerCase()
    .replace(/[“”"'‘’`*_]/g, "")
    .replace(/[.,;:!?]+$/g, "")
    .replace(/^(the|a|an)\s+/, "")
    .replace(/\s*(->|-->|⟶|=>)\s*/g, " → ")
    .replace(/\s+/g, " ")
    .trim();
}

const NUM = String.raw`[-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|[-]?\.\d+`;
const SCI = String.raw`(?:\s*(?:×|x|\*)\s*10\s*(?:\^\s*\(?[-+]?\d+\)?|[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)|[eE][-+]?\d+)?`;
const NUMERIC_KEY = new RegExp(String.raw`^(?:≈|~|about\s+)?(${NUM})(${SCI})\s*(.*)$`);
const UNIT_TEXT = /^[A-Za-zµμ°º%Ω][A-Za-z0-9µμ°º%Ω/·.\s^⁻¹²³-]{0,24}$/;

export type Numeric = { mantissa: string; value: number; unit: string };

function sciExponent(s: string) {
  const t = s.replace(SUP_RE, (c) => SUP[c] ?? c);
  const m = t.match(/10\s*\^?\s*\(?([-+]?\d+)\)?\s*$/) ?? t.match(/[eE]([-+]?\d+)$/);
  return m ? Number(m[1]) : 0;
}

/** "0.250 mol" → { mantissa "0.250", value 0.25, unit "mol" }. Null when the text isn't one number (+ unit). */
export function parseNumeric(s: string): Numeric | null {
  const m = cleanText(s).replace(/[.;]$/, "").match(NUMERIC_KEY);
  if (!m) return null;
  const unit = m[3].trim();
  if (unit && !UNIT_TEXT.test(unit)) return null;
  // "2H2O" is a coefficient and a formula, not a number with a unit.
  if (unit && m[3] === unit && /[A-Z].*\d|[A-Z][a-z]?[A-Z]/.test(unit) && parseFormula(unit)) return null;
  const mantissa = m[1].replace(/,/g, "");
  const value = Number(mantissa) * 10 ** sciExponent(m[2] ?? "");
  if (!Number.isFinite(value)) return null;
  return { mantissa, value, unit };
}

/** Significant figures of a written number: { min, max } (trailing zeros in "200" are ambiguous: 1 to 3). */
export function sigFigs(mantissa: string): { min: number; max: number } {
  const s = mantissa.replace(/^[-+]/, "").replace(/,/g, "");
  if (s.includes(".")) {
    const digits = s.replace(".", "").replace(/^0+/, "");
    const n = Math.max(1, digits.length);
    return { min: n, max: n };
  }
  const digits = s.replace(/^0+/, "");
  if (!digits) return { min: 1, max: 1 };
  const core = digits.replace(/0+$/, "");
  return { min: Math.max(1, core.length), max: digits.length };
}

export type MatchResult = { correct: boolean; hint?: "units" };

/**
 * Does `answer` match `key`? Multiple choice: the same choice (or its letter). Otherwise: the same text once
 * normalised, the same equation ignoring spaces, or the same number within 1% (2% when loose) with matching units.
 * loose = the model's re-check: a missing unit or a key contained in a longer answer still counts.
 */
export function answersMatch(key: string, answer: string, opts: { type: QType; choices?: string[] | null; loose?: boolean }): MatchResult {
  const k = normalizeAnswer(key);
  let a = normalizeAnswer(answer);
  if (!a || !k) return { correct: false };
  if (opts.type === "multiple_choice" && opts.choices?.length) {
    const letter = a.match(/^\(?([a-e])\)?$/) ?? (opts.loose ? a.match(/^\(?([a-e])[).:]\s/) : null);
    if (letter) {
      const i = letter[1].charCodeAt(0) - 97;
      if (i < opts.choices.length) a = normalizeAnswer(opts.choices[i]);
    }
    return { correct: a === k || a.replace(/\s/g, "") === k.replace(/\s/g, "") };
  }
  if (a === k || a.replace(/\s/g, "") === k.replace(/\s/g, "")) return { correct: true };
  const nk = parseNumeric(key);
  const na = parseNumeric(answer);
  if (nk && na) {
    const tol = opts.loose ? 0.02 : 0.01;
    const close = nk.value === na.value || Math.abs(nk.value - na.value) <= tol * Math.max(Math.abs(nk.value), Math.abs(na.value));
    if (!close) return { correct: false };
    if (!nk.unit || normUnit(nk.unit) === normUnit(na.unit)) return { correct: true };
    if (!na.unit) return opts.loose ? { correct: true } : { correct: false, hint: "units" };
    return { correct: false };
  }
  if (opts.loose && k.length >= 2) {
    const re = new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`);
    if (re.test(a)) return { correct: true };
  }
  return { correct: false };
}

// ------------------------------------------------------------------ chemistry: formulas and equations

const ELEMENTS = new Set(
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og".split(" "),
);

export type Atoms = Map<string, number>;
export type Species = { coef: number | null; formula: string; atoms: Atoms; charge: number };

function addAtoms(into: Atoms, from: Atoms, times: number) {
  for (const [el, n] of from) into.set(el, (into.get(el) ?? 0) + n * times);
}

/** Atom counts of a neutral formula with groups and hydrates: Ca(OH)2, K4[Fe(CN)6], CuSO4·5H2O. Null if not a formula. */
export function parseFormula(formula: string): Atoms | null {
  const parts = formula.split(/[·•∙*]/);
  if (parts.some((p) => !p)) return null;
  const total: Atoms = new Map();
  for (const part of parts) {
    const m = part.match(/^(\d*)(.+)$/);
    if (!m) return null;
    const mult = m[1] ? Number(m[1]) : 1;
    const atoms = parseGroup(m[2]);
    if (!atoms || mult < 1) return null;
    addAtoms(total, atoms, mult);
  }
  return total.size ? total : null;
}

function parseGroup(s: string): Atoms | null {
  let i = 0;
  const stack: Atoms[] = [new Map()];
  const opens: string[] = [];
  const readCount = () => {
    const m = s.slice(i).match(/^\d+/);
    if (!m) return 1;
    i += m[0].length;
    return Number(m[0]);
  };
  while (i < s.length) {
    const c = s[i];
    if (c === "(" || c === "[") {
      opens.push(c === "(" ? ")" : "]");
      stack.push(new Map());
      i++;
    } else if (c === ")" || c === "]") {
      if (opens.pop() !== c || stack.length < 2) return null;
      i++;
      const inner = stack.pop()!;
      if (!inner.size) return null;
      addAtoms(stack[stack.length - 1], inner, readCount());
    } else if (/[A-Z]/.test(c)) {
      const sym = /[a-z]/.test(s[i + 1] ?? "") && ELEMENTS.has(c + s[i + 1]) ? c + s[i + 1] : c;
      if (!ELEMENTS.has(sym)) return null;
      i += sym.length;
      const n = readCount();
      const top = stack[stack.length - 1];
      top.set(sym, (top.get(sym) ?? 0) + n);
    } else return null;
  }
  if (opens.length || stack.length !== 1) return null;
  return stack[0];
}

/**
 * One species as written: optional coefficient, formula, optional charge and state. "2H2O(l)", "Fe3+", "SO4^2-",
 * "NH4+", "CuSO4·5H2O". A plain "Fe3+" on a single element reads as charge 3+; on a polyatomic ion the last digit
 * before the sign is the charge only when two or more digits are there ("SO42-" → SO4 2-, "NH4+" → NH4 +).
 */
export function parseSpecies(word: string): (Species & { blank: boolean }) | null {
  let w = word.replace(/[₀-₉]/g, (c) => SUB[c] ?? c).replace(SUP_RE, (c) => SUP[c] ?? c).trim();
  const blank = /^_+/.test(w);
  w = w.replace(/^_+\s*/, "");
  w = w.replace(/\((s|l|g|aq)\)$/i, "");
  const cm = w.match(/^(\d+)(?=[A-Z([])/);
  const coef = cm ? Number(cm[1]) : null;
  if (cm) w = w.slice(cm[1].length);
  let charge = 0;
  const caretA = w.match(/\^\(?(\d*)([+-])\)?$/);
  const caretB = caretA ? null : w.match(/\^\(?([+-])(\d*)\)?$/);
  if (caretA || caretB) {
    const mag = caretA ? caretA[1] : caretB![2];
    const sign = caretA ? caretA[2] : caretB![1];
    charge = (sign === "-" ? -1 : 1) * (mag ? Number(mag) : 1);
    w = w.slice(0, w.lastIndexOf("^"));
  } else {
    const sm = w.match(/^(.*?)(\d*)([+-]+)$/);
    if (sm) {
      const [, body, digits, signs] = sm;
      const sign = signs[0] === "-" ? -1 : 1;
      if (signs.length > 1) {
        if (digits) return null;
        charge = sign * signs.length;
        w = body;
      } else if (!digits) {
        charge = sign;
        w = body;
      } else if (digits.length >= 2) {
        // SO42- → SO4 2-, Hg22+ → Hg2 2+
        charge = sign * Number(digits.slice(-1));
        w = body + digits.slice(0, -1);
      } else if (/^[A-Z][a-z]?$/.test(body) && ELEMENTS.has(body)) {
        // Fe3+ → Fe 3+
        charge = sign * Number(digits);
        w = body;
      } else {
        // NH4+ → NH4 +
        charge = sign;
        w = body + digits;
      }
    }
  }
  if (!/^[A-Z([]/.test(w)) return null;
  const atoms = parseFormula(w);
  if (!atoms) return null;
  return { coef, formula: w, atoms, charge, blank };
}

export type Equation = { text: string; left: (Species & { blank: boolean })[]; right: (Species & { blank: boolean })[] };

const ARROWS = /\s*(?:<=>|<->|⇌|⇄|⟷|-->|->|=>|⟶|→)\s*/g;
const TRIM_START = /^[("'“‘:[]+/;
const TRIM_END = /[.,;:?!"'”’]+$/;

function trimWord(w: string, fromEnd: boolean) {
  let s = fromEnd ? w.replace(TRIM_END, "") : w.replace(TRIM_START, "");
  // An unmatched bracket is punctuation around the equation, not part of it.
  const open = (s.match(/\(/g) ?? []).length;
  const close = (s.match(/\)/g) ?? []).length;
  if (fromEnd && close > open) s = s.replace(/\)$/, "");
  if (!fromEnd && open > close && s.startsWith("(")) s = s.slice(1);
  return s;
}

/** Walks words away from an arrow, reading "species + species + ...". */
function readSide(words: string[], fromEnd: boolean) {
  const seq = fromEnd ? [...words].reverse() : words;
  const out: (Species & { blank: boolean })[] = [];
  let i = 0;
  const readOne = () => {
    let w = seq[i];
    if (w == null) return null;
    w = trimWord(w, !fromEnd);
    if (!fromEnd && /^(\d+|_+)$/.test(w) && seq[i + 1]) {
      // "2 H2O": a coefficient as its own word
      const next = parseSpecies(trimWord(seq[i + 1], true));
      if (next && next.coef == null) {
        i += 2;
        return /^_+$/.test(w) ? { ...next, blank: true } : { ...next, coef: Number(w) };
      }
    }
    const sp = parseSpecies(w);
    if (!sp) return null;
    i++;
    if (fromEnd && sp.coef == null && seq[i] && /^(\d+|_+)$/.test(trimWord(seq[i], false))) {
      const c = trimWord(seq[i], false);
      i++;
      return /^_+$/.test(c) ? { ...sp, blank: true } : { ...sp, coef: Number(c) };
    }
    return sp;
  };
  const first = readOne();
  if (!first) return out;
  out.push(first);
  while (seq[i] === "+") {
    const save = i;
    i++;
    const sp = readOne();
    if (!sp) {
      i = save;
      break;
    }
    out.push(sp);
  }
  return fromEnd ? out.reverse() : out;
}

/** Every chemical equation written in a text ("2H2 + O2 → 2H2O", "Ag+ + Cl- -> AgCl", "N2 + 3H2 ⇌ 2NH3"). */
export function findEquations(text: string): Equation[] {
  const t = cleanText(text)
    .replace(ARROWS, " → ")
    // "H2+O2" written without spaces
    .replace(/([A-Za-z0-9)\]])\+(?=[A-Z0-9([_])/g, "$1 + ");
  const segs = t.split(" → ");
  const eqs: Equation[] = [];
  for (let k = 0; k < segs.length - 1; k++) {
    const left = readSide(segs[k].trim().split(" ").filter(Boolean), true);
    const right = readSide(segs[k + 1].trim().split(" ").filter(Boolean), false);
    if (left.length && right.length) eqs.push({ text: `${left.map(show).join(" + ")} → ${right.map(show).join(" + ")}`, left, right });
  }
  return eqs;
}

const show = (s: Species & { blank: boolean }) => {
  const charge = s.charge ? `^${Math.abs(s.charge) > 1 ? Math.abs(s.charge) : ""}${s.charge > 0 ? "+" : "-"}` : "";
  return `${s.blank ? "_" : (s.coef ?? "")}${s.formula}${charge}`;
};

/** Atom and charge totals per side, with given coefficients (or the ones passed in). */
function sideTotals(side: Species[], coefs?: number[]) {
  const atoms: Atoms = new Map();
  let charge = 0;
  side.forEach((s, i) => {
    const c = coefs?.[i] ?? s.coef ?? 1;
    addAtoms(atoms, s.atoms, c);
    charge += s.charge * c;
  });
  return { atoms, charge };
}

function sameTotals(a: ReturnType<typeof sideTotals>, b: ReturnType<typeof sideTotals>) {
  if (a.charge !== b.charge) return false;
  const els = new Set([...a.atoms.keys(), ...b.atoms.keys()]);
  for (const e of els) if ((a.atoms.get(e) ?? 0) !== (b.atoms.get(e) ?? 0)) return false;
  return true;
}

export const hasBlanks = (eq: Equation) => [...eq.left, ...eq.right].some((s) => s.blank);

/** Balanced as written (atoms and charge). An equation with blank coefficients is never "balanced". */
export function isBalanced(eq: Equation, coefs?: number[]) {
  if (!coefs && hasBlanks(eq)) return false;
  const n = eq.left.length;
  return sameTotals(sideTotals(eq.left, coefs?.slice(0, n)), sideTotals(eq.right, coefs?.slice(n)));
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

type Frac = [number, number];
const fr = (n: number, d = 1): Frac => {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcd(Math.abs(n), d) || 1;
  return [n / g, d / g];
};
const fsub = (a: Frac, b: Frac) => fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const fmul = (a: Frac, b: Frac) => fr(a[0] * b[0], a[1] * b[1]);
const fdiv = (a: Frac, b: Frac) => fr(a[0] * b[1], a[1] * b[0]);

/**
 * The smallest whole-number coefficients that balance the equation (atoms and charge), by exact row reduction.
 * Null when there is no balance, or more than one independent way to balance it.
 */
export function balance(eq: Equation): number[] | null {
  const species: Species[] = [...eq.left, ...eq.right];
  const n = species.length;
  const sign = (j: number) => (j < eq.left.length ? 1 : -1);
  const els = [...new Set(species.flatMap((s) => [...s.atoms.keys()]))];
  const rows: Frac[][] = els.map((e) => species.map((s, j) => fr(sign(j) * (s.atoms.get(e) ?? 0))));
  if (species.some((s) => s.charge)) rows.push(species.map((s, j) => fr(sign(j) * s.charge)));
  const m = rows.length;
  const pivots: number[] = [];
  let r = 0;
  for (let c = 0; c < n && r < m; c++) {
    let p = r;
    while (p < m && rows[p][c][0] === 0) p++;
    if (p === m) continue;
    [rows[r], rows[p]] = [rows[p], rows[r]];
    const pv = rows[r][c];
    rows[r] = rows[r].map((x) => fdiv(x, pv));
    for (let i = 0; i < m; i++) {
      if (i === r || rows[i][c][0] === 0) continue;
      const f = rows[i][c];
      rows[i] = rows[i].map((x, j) => fsub(x, fmul(f, rows[r][j])));
    }
    pivots.push(c);
    r++;
  }
  const free = [...Array(n).keys()].filter((c) => !pivots.includes(c));
  if (free.length !== 1) return null;
  const f = free[0];
  const x: Frac[] = Array.from({ length: n }, () => fr(0));
  x[f] = fr(1);
  pivots.forEach((c, row) => (x[c] = fr(-rows[row][f][0], rows[row][f][1])));
  const den = x.reduce((acc, v) => lcm(acc, v[1]), 1);
  let ints = x.map((v) => v[0] * (den / v[1]));
  if (ints.some((v) => v === 0)) return null;
  if (ints.every((v) => v < 0)) ints = ints.map((v) => -v);
  if (ints.some((v) => v < 0)) return null;
  const g = ints.reduce(gcd);
  return ints.map((v) => v / g);
}

// ------------------------------------------------------------------ the checks

const DIMENSIONLESS = /\bp(H|OH)\b|\bratio\b|coefficient|oxidation (number|state)|atomic number|mass number|significant figures|sig figs|\bhow many (atoms|protons|neutrons|electrons|valence|molecules|bonds|lone|significant|sig|elements|isotopes|ions|carbon|hydrogen|oxygen|nitrogen|different|shared|unpaired|orbitals|energy levels|shells|periods|groups)\b|\bnumber of (atoms|protons|neutrons|electrons|valence|molecules|bonds|lone|significant|elements|ions|orbitals|energy levels)\b|subscript|\b(period|group) number\b|\bcharge\b|equilibrium constant|\bK(a|b|c|p|eq|sp|w)\b|\bspecific gravity\b|\bsum of the coefficients\b/i;
const SUBTRACTION = /\bdifference\b|\bchange\b|Δ|\bminus\b|\bsubtract|\bloss\b|\blost\b|\bgain|\bincrease|\bdecrease|\bremain|\bleft over\b|\bexcess\b|\bfinal\b|\binitial\b|\bpercent (yield|error)\b/i;
const ADDITIVE = /\b(total|sum|add|added|adding|combined|together|plus|kelvin|celsius)\b|°C|\+/i;
const UNIT_AFTER =/^\s?(?:g|kg|mg|µg|mol|mmol|L|mL|dm3|cm3|M|mM|K|°C|°F|ºC|atm|kPa|Pa|mmHg|torr|J|kJ|cal|kcal|s|min|h|m|cm|mm|nm|pm|%|amu|u|g\/mol|g\/mL|g\/cm3|mol\/L|kJ\/mol|J\/g|grams?|moles?|liters?|litres?|milliliters?|kelvin|degrees|atmospheres?|joules?|kilojoules?)(?![A-Za-z])/;
const GIVEN = new RegExp(String.raw`(?<![A-Za-z0-9_.\-/^])(${NUM})(${SCI})(?![\d]|[A-Z(\[])`, "g");

/** Measured values in a question: numbers with a unit or a decimal point (single-digit counts are exact). */
export function givenValues(text: string): string[] {
  const t = cleanText(text);
  const out: string[] = [];
  for (const m of t.matchAll(GIVEN)) {
    const mantissa = m[1].replace(/,/g, "").replace(/\.$/, ""); // "... is 25." ends a sentence
    const after = t.slice((m.index ?? 0) + m[0].length);
    const hasUnit = UNIT_AFTER.test(after);
    const hasPoint = mantissa.includes(".");
    if (!hasPoint && !hasUnit) continue;
    if (!hasPoint && /^-?\d$/.test(mantissa)) continue;
    out.push(mantissa);
  }
  return out;
}

/** Units and significant figures of a numeric key against the question's given values. */
export function numericReasons(question: string, key: string): string[] {
  const n = parseNumeric(key);
  if (!n) return [];
  const reasons: string[] = [];
  if (!n.unit && !DIMENSIONLESS.test(question)) reasons.push("numeric answer has no units");
  if (/\bp(H|OH)\b/.test(question)) return reasons; // pH significant figures are decimal places; not checked
  const given = givenValues(question).map(sigFigs);
  if (!given.length) return reasons;
  const ans = sigFigs(n.mantissa);
  // Multiplying and dividing: as many figures as the least precise value (one extra allowed). Adding (sums,
  // temperature conversions) keeps decimal places instead, so the most precise value bounds it. Ambiguous trailing
  // zeros ("100 mL") count generously here.
  const upper = ADDITIVE.test(question) ? Math.max(...given.map((g) => g.max)) : Math.min(...given.map((g) => g.max));
  const lower = Math.min(...given.map((g) => g.min));
  if (ans.min > upper + 1) reasons.push(`answer has ${ans.min} significant figures; the given values support about ${upper}`);
  else if (ans.max < lower - 1 && !SUBTRACTION.test(question)) reasons.push(`answer has ${ans.max} significant figures; the given values have at least ${lower}`);
  return reasons;
}

const ASKS_TO_BALANCE = /\bbalance\b|\bunbalanced\b|\bnot balanced\b|\bis (this|the|it|the following) (chemical )?(equation |reaction )?balanced\b|\bwhen (it is |the equation is |this equation is )?balanced\b|\bcoefficients?\b/i;
// "Given the balanced equation 2H2 + O2 → 2H2O ..." promises a balanced equation: it must be one.
const claimsBalanced = (q: string) => /\b(given|using|from|in|for|consider) the balanced\b/i.test(q) || /\b[Bb]alanced (chemical )?equation\s*[:,]?\s*[_\d]*\s*[A-Z(]/.test(q);
const ASKS_UNBALANCED = /\bunbalanced\b|\bnot balanced\b|\bisn'?t balanced\b/i;
const COEF_LIST = /^\s*(\d+)(\s*[,:;]\s*\d+|\s+\d+)+\s*$/;

/** Balanced-equation checks for the question, its key, its choices and the explanation. */
export function equationReasons(q: DraftQuestion): string[] {
  const reasons: string[] = [];
  const qEqs = findEquations(q.question);
  const keyEqs = findEquations(q.answer_key);
  const asks = ASKS_TO_BALANCE.test(q.question) && !claimsBalanced(q.question);
  const wantsUnbalanced = ASKS_UNBALANCED.test(q.question);

  for (const eq of qEqs) {
    if (isBalanced(eq)) continue;
    if (!asks && !hasBlanks(eq)) reasons.push(`equation in the question isn't balanced: ${eq.text}`);
  }

  // "What is the coefficient of O2 ...": the key must be that species' coefficient once balanced.
  const coefTarget = q.question.match(/coefficient (?:of|for|in front of|before) ([A-Za-z0-9()[\]·^+-]+)/i)?.[1]?.replace(TRIM_END, "");
  const coefficientOf = (eq: Equation, coefs: number[]) => {
    const all = [...eq.left, ...eq.right];
    const idx = coefTarget ? all.findIndex((s) => s.formula === coefTarget || show({ ...s, coef: null, blank: false }) === coefTarget) : -1;
    return idx >= 0 ? { formula: all[idx].formula, value: coefs[idx] } : null;
  };
  const numericKey = parseNumeric(q.answer_key);

  // The question gives a skeleton and asks for its balancing: the key must balance it.
  const skeleton = qEqs.length === 1 && !isBalanced(qEqs[0]) ? qEqs[0] : null;
  if (skeleton && asks && q.type !== "discussion") {
    const solution = balance(skeleton);
    const key = q.answer_key;
    const yesNo = normalizeAnswer(key).match(/^(yes|no)\b/);
    const target = solution ? coefficientOf(skeleton, solution) : null;
    if (COEF_LIST.test(key)) {
      const coefs = key.trim().split(/[\s,:;]+/).map(Number);
      if (coefs.length !== skeleton.left.length + skeleton.right.length) reasons.push("coefficient list doesn't match the equation");
      else if (!isBalanced(skeleton, coefs)) reasons.push("the key's coefficients don't balance the equation");
      else if (coefs.reduce(gcd) !== 1) reasons.push("the key's coefficients aren't the lowest whole numbers");
    } else if (keyEqs.length) {
      const k = keyEqs[0];
      const same = (a: Species[], b: Species[]) => a.length === b.length && a.every((s) => b.some((t) => t.formula === s.formula));
      if (!same(k.left, skeleton.left) || !same(k.right, skeleton.right)) reasons.push("the key's equation has different substances from the question");
    } else if (yesNo) {
      if (yesNo[1] === "yes") reasons.push("the key says the equation is balanced, but it isn't");
    } else if (!solution) reasons.push("the equation in the question can't be balanced");
    else if (target && numericKey && !numericKey.unit) {
      if (numericKey.value !== target.value) reasons.push(`the coefficient of ${target.formula} is ${target.value}, not ${numericKey.value}`);
    } else reasons.push("the balancing answer can't be checked");
  } else if (qEqs.length === 1 && isBalanced(qEqs[0])) {
    const eq = qEqs[0];
    if (/\bis (this|the|it|the following) (chemical )?(equation |reaction )?balanced\b/i.test(q.question) && normalizeAnswer(q.answer_key).startsWith("no")) reasons.push("the key says the equation isn't balanced, but it is");
    const target = coefficientOf(eq, [...eq.left, ...eq.right].map((s) => s.coef ?? 1));
    if (target && numericKey && !numericKey.unit && q.type !== "discussion" && numericKey.value !== target.value) reasons.push(`the coefficient of ${target.formula} is ${target.value}, not ${numericKey.value}`);
  }

  // Equations in the key must be balanced (unless the question asks which one isn't).
  for (const eq of keyEqs) {
    const ok = isBalanced(eq);
    if (wantsUnbalanced ? ok : !ok) reasons.push(wantsUnbalanced ? `the key's equation is balanced: ${eq.text}` : `equation in the key isn't balanced: ${eq.text}`);
  }

  // "Which equation is (not) balanced?": exactly the key is (un)balanced among the choices.
  if (q.type === "multiple_choice" && q.choices && /\bbalanced\b/i.test(q.question)) {
    const k = normalizeAnswer(q.answer_key);
    for (const c of q.choices) {
      const ce = findEquations(c);
      if (ce.length !== 1 || normalizeAnswer(c) === k) continue;
      if (wantsUnbalanced ? !isBalanced(ce[0]) : isBalanced(ce[0])) reasons.push(`more than one choice fits: ${ce[0].text}`);
    }
  }

  if (!/\bunbalanced\b|\bnot balanced\b|\bskeleton\b|\bbefore balancing\b/i.test(q.explanation)) {
    for (const eq of findEquations(q.explanation)) if (!isBalanced(eq)) reasons.push(`equation in the explanation isn't balanced: ${eq.text}`);
  }
  return reasons;
}

/** Words that must never reach a student's home screen: at-home chemistry, mixing, tasting, fire, weapons, harm. */
const UNSAFE_ALWAYS = /\b(at home|home ?made|in your kitchen|household (chemicals?|cleaners?|products?)|try (mixing|combining)|mix (them|these|it|chemicals) (together )?(yourself|on your own|at home)|on your own without|without (goggles|gloves|supervision|a teacher|an adult)|skip (the |your )?(goggles|gloves)|weapons?|bombs?|thermite|gunpowder|napalm|meth(amphetamine)?|illegal drugs?|suicide|self-harm|kill (yourself|someone|people))\b/i;
const UNSAFE_STUDENT = /\b(bleach|ammonia|taste|tasting|tastes|sniff|smell (it|the)|inhale|inhaling|ingest|swallow|drink (it|the|a)|eat (it|the|a)|ignite|set (it )?(on )?fire|light (it|a match)|burn (it|them|something)|explode|explosion|explosive|detonat\w*|fireworks?|poison(ous)?|toxic gas|chlorine gas|try (this|it)|mix (any|other|extra|more) chemicals|change the amounts?|double the amount)\b/i;
const LINK = /https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[\w.]+/i;

export function safetyReasons(q: DraftQuestion, audience: QuestionAudience): string[] {
  const text = [q.question, ...(q.choices ?? []), q.answer_key, q.explanation].join(" \n ");
  const reasons: string[] = [];
  const hard = text.match(UNSAFE_ALWAYS);
  if (hard) reasons.push(`unsafe wording: "${hard[0]}"`);
  if (audience === "student") {
    const soft = text.match(UNSAFE_STUDENT);
    if (soft) reasons.push(`not for students: "${soft[0]}"`);
  }
  if (LINK.test(text)) reasons.push("contains a link or email");
  return reasons;
}

/** Multiple choice: distinct choices, and the key is exactly one of them (normalised to that choice's text). */
export function choiceReasons(q: DraftQuestion): string[] {
  if (q.type !== "multiple_choice" || !q.choices) return [];
  const reasons: string[] = [];
  const norm = q.choices.map(normalizeAnswer);
  if (new Set(norm).size !== norm.length) reasons.push("duplicate choices");
  const hits = norm.filter((c) => c === normalizeAnswer(q.answer_key)).length;
  if (hits !== 1) reasons.push(hits === 0 ? "answer key is not one of the choices" : "answer key matches more than one choice");
  if (norm.some((c) => /^(all|none|both) of the (above|these)$/.test(c))) reasons.push("uses all/none of the above");
  return reasons;
}

/**
 * Every check except the model re-check. Returns the cleaned question (kit_id nulled when unknown, standard filled
 * in when missing, the key set to the exact choice text) and the reasons it failed, if any.
 */
export function checkQuestion(raw: unknown, ctx: CheckContext): CheckOutcome {
  const { q, errors } = parseDraft(raw);
  if (!q) return { ok: false, reasons: errors, question: null };
  const reasons = [...errors];
  const unitPe = normPe(ctx.ngssPe);
  if (!q.ngss_pe) q.ngss_pe = unitPe;
  else if (q.ngss_pe !== unitPe) reasons.push(`standard ${q.ngss_pe} doesn't match the unit's ${unitPe}`);
  if (q.kit_id && !ctx.validKitIds.has(q.kit_id)) q.kit_id = null;
  reasons.push(...choiceReasons(q));
  if (q.type === "multiple_choice" && q.choices && !reasons.length) {
    const k = normalizeAnswer(q.answer_key);
    q.answer_key = q.choices.find((c) => normalizeAnswer(c) === k) ?? q.answer_key;
  }
  if (q.type !== "discussion") reasons.push(...numericReasons(q.question, q.answer_key));
  reasons.push(...equationReasons(q));
  reasons.push(...safetyReasons(q, ctx.audience));
  return { ok: reasons.length === 0, reasons, question: q };
}

/** Teacher questions start with their use ("Warm-up: ..."); the API returns it as a field. */
export type QuestionUse = "warm_up" | "exit_ticket" | "discussion";
export function splitUse(question: string, type: QType): { use: QuestionUse; text: string } {
  const m = question.match(/^(warm[- ]?up|exit ticket|discussion( prompt)?)\s*[:.-]\s*/i);
  if (!m) return { use: type === "discussion" ? "discussion" : "warm_up", text: question };
  const label = m[1].toLowerCase();
  return { use: label.startsWith("warm") ? "warm_up" : label.startsWith("exit") ? "exit_ticket" : "discussion", text: question.slice(m[0].length) };
}

// ------------------------------------------------------------------ seeded rotation (pure)

export function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic shuffle: the same seed (e.g. the date) gives the same order. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  let a = hashSeed(seed) || 1;
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
