import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { contentItems, curieAiCalls, curieAiOrgSettings, curieJobs, curieKitCatalog, curieQuestionBatches, curieQuestions } from "@/db/schema";
import { SAMPLE_QUESTIONS } from "@/content/curie-sample-questions";
import { createClass, joinClass, setAssigned } from "@/lib/classes";
import { authorize, CurieError, SYSTEM_ACTOR } from "@/lib/curie-ai/gateway";
import { actorCan, type Actor } from "@/lib/curie-ai/policy";
import { setTransportForTests } from "@/lib/curie-ai/providers";
import {
  answersMatch,
  balance,
  checkQuestion,
  findEquations,
  givenValues,
  isBalanced,
  numericReasons,
  parseFormula,
  parseNumeric,
  parseSpecies,
  seededShuffle,
  sigFigs,
  splitUse,
} from "@/lib/curie-ai/question-check";
import { activeUnits, buildPrompt, checkAnswer, draftBatch, questionsFor, reviewBatch, reviewQuestion, runQuestionBatchJob, scheduleNightlyBatches, batchDetail } from "@/lib/curie-ai/questions";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));

const eq1 = (t: string) => {
  const e = findEquations(t);
  expect(e).toHaveLength(1);
  return e[0];
};
const ctx = (audience: "student" | "teacher" = "student", kits: string[] = ["CHEM-901"]) => ({ audience, ngssPe: "HS-PS1-7", validKitIds: new Set(kits) });
const q = (over: Record<string, unknown>) => ({ question: "What is the formula for table salt?", type: "short_answer", choices: null, answer_key: "NaCl", explanation: "Sodium chloride is one sodium for each chloride.", ngss_pe: "HS-PS1-7", kit_id: null, ...over });

describe("question-check: chemical equations", () => {
  it("parses formulas with groups, brackets and hydrates", () => {
    expect(Object.fromEntries(parseFormula("Ca(OH)2")!)).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(Object.fromEntries(parseFormula("Al2(SO4)3")!)).toEqual({ Al: 2, S: 3, O: 12 });
    expect(Object.fromEntries(parseFormula("K4[Fe(CN)6]")!)).toEqual({ K: 4, Fe: 1, C: 6, N: 6 });
    expect(Object.fromEntries(parseFormula("CuSO4·5H2O")!)).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula("Which")).toBeNull();
    expect(parseFormula("Ca(OH")).toBeNull();
    expect(parseFormula("Xx2")).toBeNull();
  });

  it("reads charges and states", () => {
    expect(parseSpecies("Fe3+")).toMatchObject({ formula: "Fe", charge: 3 });
    expect(parseSpecies("NH4+")).toMatchObject({ formula: "NH4", charge: 1 });
    expect(parseSpecies("SO4^2-")).toMatchObject({ formula: "SO4", charge: -2 });
    expect(parseSpecies("SO₄²⁻")).toMatchObject({ formula: "SO4", charge: -2 });
    expect(parseSpecies("Cl-(aq)")).toMatchObject({ formula: "Cl", charge: -1 });
    expect(parseSpecies("2H2O(l)")).toMatchObject({ formula: "H2O", coef: 2, charge: 0 });
  });

  it("tells balanced from unbalanced", () => {
    expect(isBalanced(eq1("Balance it: 2H2 + O2 → 2H2O"))).toBe(true);
    expect(isBalanced(eq1("H2 + O2 -> H2O"))).toBe(false);
    expect(isBalanced(eq1("N2 + 3H2 ⇌ 2NH3"))).toBe(true);
    expect(isBalanced(eq1("N2 + H2 <=> NH3"))).toBe(false);
    expect(isBalanced(eq1("Ca(OH)2 + 2HCl → CaCl2 + 2H2O"))).toBe(true);
    expect(isBalanced(eq1("Ca(OH)2 + HCl → CaCl2 + H2O"))).toBe(false);
    expect(isBalanced(eq1("2 Al + 3 CuSO4 → Al2(SO4)3 + 3 Cu"))).toBe(true);
    expect(isBalanced(eq1("Heating gives CuSO4·5H2O → CuSO4 + 5H2O."))).toBe(true);
    expect(isBalanced(eq1("CuSO4·5H2O → CuSO4 + H2O"))).toBe(false);
    expect(isBalanced(eq1("Ag+ + Cl- → AgCl"))).toBe(true);
    expect(isBalanced(eq1("Fe3+ + Cl- → FeCl3"))).toBe(false); // atoms off and charge off
    expect(isBalanced(eq1("Zn + Cu2+ → Zn2+ + Cu"))).toBe(true);
    expect(isBalanced(eq1("CH4(g) + 2O2(g) → CO2(g) + 2H2O(l)"))).toBe(true);
    expect(isBalanced(eq1("H₂ + Cl₂ → 2HCl"))).toBe(true);
    expect(isBalanced(eq1("H2+O2→H2O"))).toBe(false);
  });

  it("finds no equation in plain prose", () => {
    expect(findEquations("Heat flows from hot → cold objects.")).toEqual([]);
    expect(findEquations("What is the formula for water?")).toEqual([]);
  });

  it("finds the lowest whole-number coefficients", () => {
    expect(balance(eq1("Fe + O2 → Fe2O3"))).toEqual([4, 3, 2]);
    expect(balance(eq1("C8H18 + O2 → CO2 + H2O"))).toEqual([2, 25, 16, 18]);
    expect(balance(eq1("CuSO4·5H2O → CuSO4 + H2O"))).toEqual([1, 1, 5]);
  });

  it("checks equations in questions, keys and choices", () => {
    expect(checkQuestion(q({ question: "Write the balanced equation for hydrogen burning in oxygen.", answer_key: "2H2 + O2 → 2H2O", explanation: "Four H and two O on each side." }), ctx()).ok).toBe(true);
    const bad = checkQuestion(q({ question: "Write the balanced equation for hydrogen burning in oxygen.", answer_key: "H2 + O2 → H2O" }), ctx());
    expect(bad.ok).toBe(false);
    expect(bad.reasons.join()).toMatch(/key isn't balanced/);
    expect(checkQuestion(q({ question: "Given the balanced equation H2 + O2 → H2O, how many moles of water form from 2 mol of H2?", answer_key: "2 mol" }), ctx()).ok).toBe(false);
    // A skeleton to balance: the key must balance it, in lowest terms.
    expect(checkQuestion(q({ question: "Balance: Fe + O2 → Fe2O3. Give the coefficients in order.", answer_key: "4, 3, 2" }), ctx()).ok).toBe(true);
    expect(checkQuestion(q({ question: "Balance: Fe + O2 → Fe2O3. Give the coefficients in order.", answer_key: "2, 3, 1" }), ctx()).ok).toBe(false);
    expect(checkQuestion(q({ question: "Balance: Fe + O2 → Fe2O3. Give the coefficients in order.", answer_key: "8, 6, 4" }), ctx()).ok).toBe(false);
    expect(checkQuestion(q({ question: "What is the coefficient of O2 when Fe + O2 → Fe2O3 is balanced?", answer_key: "3" }), ctx()).ok).toBe(true);
    expect(checkQuestion(q({ question: "What is the coefficient of O2 when Fe + O2 → Fe2O3 is balanced?", answer_key: "2" }), ctx()).ok).toBe(false);
    expect(checkQuestion(q({ question: "Is this equation balanced? Fe + O2 → Fe2O3", answer_key: "No" }), ctx()).ok).toBe(true);
    expect(checkQuestion(q({ question: "Is this equation balanced? Fe + O2 → Fe2O3", answer_key: "Yes" }), ctx()).ok).toBe(false);
    // Which one is balanced: exactly the key.
    const mc = { type: "multiple_choice", question: "Which equation is balanced?", answer_key: "2H2 + O2 → 2H2O", explanation: "Four H and two O on each side." };
    expect(checkQuestion(q({ ...mc, choices: ["H2 + O2 → H2O", "2H2 + O2 → 2H2O", "H2 + 2O2 → 2H2O"] }), ctx()).ok).toBe(true);
    expect(checkQuestion(q({ ...mc, choices: ["H2 + Cl2 → 2HCl", "2H2 + O2 → 2H2O", "H2 + 2O2 → 2H2O"] }), ctx()).ok).toBe(false);
    // An unbalanced equation in the explanation fails too.
    expect(checkQuestion(q({ explanation: "Sodium reacts with chlorine: Na + Cl2 → NaCl." }), ctx()).ok).toBe(false);
  });
});

describe("question-check: numbers, units and significant figures", () => {
  it("counts significant figures", () => {
    expect(sigFigs("0.00250")).toEqual({ min: 3, max: 3 });
    expect(sigFigs("2.50")).toEqual({ min: 3, max: 3 });
    expect(sigFigs("200")).toEqual({ min: 1, max: 3 });
    expect(sigFigs("200.")).toEqual({ min: 3, max: 3 });
    expect(sigFigs("1005")).toEqual({ min: 4, max: 4 });
    expect(sigFigs("0")).toEqual({ min: 1, max: 1 });
  });

  it("reads numeric answers and given values", () => {
    expect(parseNumeric("0.0428 mol")).toMatchObject({ mantissa: "0.0428", unit: "mol" });
    expect(parseNumeric("6.02 × 10^23 atoms")).toMatchObject({ mantissa: "6.02", unit: "atoms" });
    expect(parseNumeric("6.02 × 10^23 atoms")!.value).toBeCloseTo(6.02e23, -20);
    expect(parseNumeric("2H2O")).toBeNull();
    expect(parseNumeric("Sodium chloride")).toBeNull();
    expect(givenValues("A 2.50 g sample of NaCl (58.44 g/mol) dissolves in 100 mL of water at 25 °C. Use 2 trials.")).toEqual(["2.50", "58.44", "100", "25"]);
    expect(givenValues("For HS-PS1-5, use CuSO4·5H2O.")).toEqual([]);
  });

  it("needs units unless the quantity is unitless", () => {
    expect(numericReasons("How many moles are in 2.50 g of NaCl (58.44 g/mol)?", "0.0428")).toContain("numeric answer has no units");
    expect(numericReasons("How many moles are in 2.50 g of NaCl (58.44 g/mol)?", "0.0428 mol")).toEqual([]);
    expect(numericReasons("How many atoms are in one molecule of CO2?", "3")).toEqual([]);
    expect(numericReasons("What is the pH of a 0.010 M HCl solution?", "2.00")).toEqual([]);
  });

  it("flags answers with too many or too few significant figures", () => {
    expect(numericReasons("How many moles are in 2.50 g of NaCl (58.44 g/mol)?", "0.04277891 mol").join()).toMatch(/significant figures/);
    expect(numericReasons("How many moles are in 2.5 g of NaCl (58.44 g/mol)?", "0.04278 mol").join()).toMatch(/significant figures/);
    expect(numericReasons("How many moles are in 2.5 g of NaCl (58.44 g/mol)?", "0.043 mol")).toEqual([]);
    expect(numericReasons("What mass of NaCl is in 0.5000 mol? Use 58.443 g/mol.", "30 g").join()).toMatch(/significant figures/);
    expect(numericReasons("What mass of NaCl is in 0.5000 mol? Use 58.443 g/mol.", "29.22 g")).toEqual([]);
    expect(numericReasons("What mass of NaCl is in 0.500 mol? Use 58.44 g/mol.", "29.2 g")).toEqual([]);
    // Adding keeps decimal places: 25.0 + 273.15
    expect(numericReasons("Convert 25.0 °C to kelvin.", "298.2 K")).toEqual([]);
    // Ambiguous trailing zeros count generously: 10 mL of 1.00 M diluted to 100 mL.
    expect(numericReasons("10 mL of 1.00 M HCl is diluted to 100 mL. What is the new concentration?", "0.100 M")).toEqual([]);
  });
});

describe("question-check: format, choices, kits and safety", () => {
  it("requires the multiple-choice key to be exactly one of distinct choices", () => {
    const base = { type: "multiple_choice", question: "Which particle has a negative charge?", choices: ["Proton", "Neutron", "Electron"], explanation: "Electrons are negative." };
    const ok = checkQuestion(q({ ...base, answer_key: "electron" }), ctx());
    expect(ok.ok).toBe(true);
    expect(ok.question!.answer_key).toBe("Electron"); // normalised to the choice's own text
    expect(checkQuestion(q({ ...base, answer_key: "Positron" }), ctx()).reasons).toContain("answer key is not one of the choices");
    expect(checkQuestion(q({ ...base, choices: ["Proton", "Electron", "electron"], answer_key: "Electron" }), ctx()).reasons).toContain("duplicate choices");
    expect(checkQuestion(q({ ...base, choices: ["Proton", "Electron"], answer_key: "Electron" }), ctx()).ok).toBe(false);
    expect(checkQuestion(q({ ...base, choices: null, answer_key: "Electron" }), ctx()).ok).toBe(false);
  });

  it("enforces the schema and length limits", () => {
    expect(checkQuestion({ question: "", type: "short_answer" }, ctx()).question).toBeNull();
    expect(checkQuestion(q({ type: "essay" }), ctx()).question).toBeNull();
    expect(checkQuestion(q({ question: "x".repeat(400) }), ctx()).reasons).toContain("question is too long");
    expect(checkQuestion(q({ answer_key: "" }), ctx()).reasons).toContain("no answer key");
    expect(checkQuestion(q({ explanation: "" }), ctx()).reasons).toContain("explanation is too short");
    expect(checkQuestion(q({ answer_key: "a".repeat(80) }), ctx()).reasons).toContain("short answer key is too long");
    expect(checkQuestion(q({ ngss_pe: "HS-PS1-5" }), ctx()).ok).toBe(false);
    expect(checkQuestion(q({ ngss_pe: "" }), ctx()).question!.ngss_pe).toBe("HS-PS1-7");
  });

  it("drops a kit_id that isn't an active catalog kit", () => {
    expect(checkQuestion(q({ kit_id: "chem-901" }), ctx()).question!.kit_id).toBe("CHEM-901");
    const r = checkQuestion(q({ kit_id: "CHEM-404" }), ctx());
    expect(r.ok).toBe(true);
    expect(r.question!.kit_id).toBeNull();
  });

  it("keeps unsafe ideas away from students", () => {
    expect(checkQuestion(q({ question: "Try mixing vinegar and baking soda at home. What gas forms?", answer_key: "CO2" }), ctx("teacher")).ok).toBe(false);
    expect(checkQuestion(q({ question: "Why do acids taste sour?", type: "discussion", answer_key: "" }), ctx("student")).ok).toBe(false);
    expect(checkQuestion(q({ question: "Why do acids taste sour?", type: "discussion", answer_key: "" }), ctx("teacher")).ok).toBe(true);
    expect(checkQuestion(q({ question: "What gas forms when you mix bleach with ammonia?", answer_key: "Chloramine" }), ctx("student")).ok).toBe(false);
    expect(checkQuestion(q({ explanation: "See https://example.com for more about salt." }), ctx()).ok).toBe(false);
  });

  it("passes every question in the fixed sample set", () => {
    for (const s of SAMPLE_QUESTIONS) {
      const r = checkQuestion(s, { audience: "student", ngssPe: s.ngss_pe, validKitIds: new Set() });
      expect({ id: s.id, reasons: r.reasons }).toEqual({ id: s.id, reasons: [] });
    }
    expect(new Set(SAMPLE_QUESTIONS.map((s) => s.id)).size).toBe(SAMPLE_QUESTIONS.length);
    expect(SAMPLE_QUESTIONS.length).toBeGreaterThanOrEqual(6);
  });

  it("marks answers", () => {
    expect(answersMatch("Electron", "electron", { type: "multiple_choice", choices: ["Proton", "Electron"] }).correct).toBe(true);
    expect(answersMatch("Electron", "b", { type: "multiple_choice", choices: ["Proton", "Electron"] }).correct).toBe(true);
    expect(answersMatch("Electron", "Proton", { type: "multiple_choice", choices: ["Proton", "Electron"] }).correct).toBe(false);
    expect(answersMatch("298.2 K", "298.2 kelvin", { type: "short_answer" }).correct).toBe(true);
    expect(answersMatch("18.02 g/mol", "18.0 g/mol", { type: "short_answer" }).correct).toBe(true);
    expect(answersMatch("18.02 g/mol", "18.02", { type: "short_answer" })).toEqual({ correct: false, hint: "units" });
    expect(answersMatch("18.02 g/mol", "20 g/mol", { type: "short_answer" }).correct).toBe(false);
    expect(answersMatch("H2O", "H₂O.", { type: "short_answer" }).correct).toBe(true);
    expect(answersMatch("2H2 + O2 → 2H2O", "2H2+O2->2H2O", { type: "short_answer" }).correct).toBe(true);
    expect(answersMatch("Neutron", "The neutron", { type: "short_answer" }).correct).toBe(true);
    expect(answersMatch("CO2", "It makes CO2 gas", { type: "short_answer" }).correct).toBe(false);
    expect(answersMatch("CO2", "It makes CO2 gas", { type: "short_answer", loose: true }).correct).toBe(true);
  });

  it("rotates deterministically and reads a teacher question's use", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(seededShuffle(items, "2026-12-04")).toEqual(seededShuffle(items, "2026-12-04"));
    expect([...seededShuffle(items, "2026-12-05")].sort()).toEqual(items);
    expect(splitUse("Exit ticket: Name one product.", "short_answer")).toEqual({ use: "exit_ticket", text: "Name one product." });
    expect(splitUse("Warm-up: What is a mole?", "short_answer").use).toBe("warm_up");
    expect(splitUse("Why?", "discussion").use).toBe("discussion");
  });
});

// ------------------------------------------------------------------ with a database

const staff = { adminId: randomUUID(), email: "reviewer@curiocrate.test" };
const RATES = "HS Chemistry|HS-PS1-5";
const MOLES = "HS Chemistry|HS-PS1-7";

async function jobFor(batchId: string) {
  const d = await db();
  const [job] = await d.select().from(curieJobs).where(and(eq(curieJobs.kind, "questions_batch"), eq(curieJobs.refId, batchId)));
  return job;
}
async function batchFor(unitKey: string, audience: string) {
  const d = await db();
  const [b] = await d.select().from(curieQuestionBatches).where(and(eq(curieQuestionBatches.unitKey, unitKey), eq(curieQuestionBatches.audience, audience)));
  return b;
}

function nvidiaReply(content: unknown) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 200 } }), { status: 200, headers: { "Content-Type": "application/json" } });
}

const LIVE_QUESTIONS = [
  { question: "What is the molar mass of water, H2O? Use H = 1.008 g/mol and O = 16.00 g/mol.", type: "multiple_choice", choices: ["18.02 g/mol", "17.01 g/mol", "16.00 g/mol", "34.02 g/mol"], answer_key: "18.02 g/mol", explanation: "2 × 1.008 + 16.00 = 18.02 g/mol.", ngss_pe: "HS-PS1-7", kit_id: "CHEM-902" },
  { question: "How many moles are in 36.04 g of water (molar mass 18.02 g/mol)?", type: "short_answer", choices: null, answer_key: "2.000 mol", explanation: "36.04 g ÷ 18.02 g/mol = 2.000 mol.", ngss_pe: "HS-PS1-7", kit_id: "CHEM-999" },
  { question: "Why do chemists count particles in moles instead of one by one?", type: "discussion", choices: null, answer_key: "", explanation: "Particles are so small that even a drop holds trillions; a mole groups 6.022 × 10^23 of them.", ngss_pe: "HS-PS1-7", kit_id: null },
  // bad: key not among the choices
  { question: "Which unit is used for amount of substance?", type: "multiple_choice", choices: ["Gram", "Liter", "Kelvin", "Joule"], answer_key: "Mole", explanation: "The mole is the SI unit for amount of substance.", ngss_pe: "HS-PS1-7", kit_id: null },
  // bad: unbalanced equation in the key
  { question: "Write the balanced equation for hydrogen reacting with oxygen to make water.", type: "short_answer", choices: null, answer_key: "H2 + O2 → H2O", explanation: "Hydrogen and oxygen make water.", ngss_pe: "HS-PS1-7", kit_id: null },
  // bad: at-home chemistry
  { question: "Try mixing baking soda and vinegar at home. What gas forms?", type: "short_answer", choices: null, answer_key: "CO2", explanation: "The reaction makes carbon dioxide gas.", ngss_pe: "HS-PS1-7", kit_id: null },
  // bad: too many significant figures
  { question: "How many moles are in 2.5 g of NaCl (molar mass 58.44 g/mol)?", type: "short_answer", choices: null, answer_key: "0.04278 mol", explanation: "2.5 g ÷ 58.44 g/mol.", ngss_pe: "HS-PS1-7", kit_id: null },
  // bad only on the model's re-check (its key is wrong)
  { question: "Which particle in an atom has no electric charge?", type: "multiple_choice", choices: ["Proton", "Neutron", "Electron"], answer_key: "Proton", explanation: "Protons have no charge.", ngss_pe: "HS-PS1-7", kit_id: null },
];
const TRUE_ANSWERS: Record<string, string> = {
  [LIVE_QUESTIONS[0].question]: "18.02 g/mol",
  [LIVE_QUESTIONS[1].question]: "2.00 mol",
  [LIVE_QUESTIONS[7].question]: "Neutron",
};

describe("question batches, serving and review", () => {
  let classId = "";
  let orgId = "";
  let teacherId = "";
  const SECRETS = ["Maya Secretname", "Period 9 Hidden"];

  beforeAll(async () => {
    await freshDb();
    const d = await db();
    await d.delete(curieKitCatalog); // whatever the seed holds, these tests use their own two kits
    const [lesson] = await d.select().from(contentItems).where(isNotNull(contentItems.kitId)).limit(1);
    await d.insert(curieKitCatalog).values([
      { kitId: "CHEM-901", kitRef: lesson.kitId, name: "Reaction Rates Kit", summary: "Students vary temperature to measure how fast a reaction goes.", subject: "Chemistry", course: "HS Chemistry", ngssPe: ["HS-PS1-5"], topics: ["reaction rate", "temperature", "catalysts"], classPeriods: 2, safetyNotes: "Goggles required" },
      { kitId: "CHEM-902", name: "Counting Moles Kit", summary: "Students weigh samples and convert grams to moles.", subject: "Chemistry", course: "HS Chemistry", ngssPe: ["HS-PS1-7"], topics: ["moles", "molar mass", "stoichiometry"], classPeriods: 1, safetyNotes: "" },
      { kitId: "CHEM-903", name: "Retired Kit", subject: "Chemistry", course: "HS Chemistry", ngssPe: ["HS-PS1-1"], topics: ["atoms"], status: "retired" },
    ]);
    const t = await makeTeacher();
    teacherId = t.id;
    orgId = t.orgId!;
    const c = await createClass(t.id, orgId, SECRETS[1]);
    classId = c.id;
    await joinClass(c.classCode, SECRETS[0]);
    await setAssigned(classId, lesson.id, true);
  });

  afterEach(() => {
    setTransportForTests(null);
    delete process.env.CURIE_KEY_QUESTIONS;
    delete process.env.CURIE_MODEL_QUESTIONS;
  });

  it("finds one unit per active course and standard", async () => {
    const units = await activeUnits();
    expect(units.map((u) => u.key)).toEqual([RATES, MOLES]);
    expect(units[0].kits.map((k) => k.kitId)).toEqual(["CHEM-901"]);
  });

  it("schedules each unit and audience once a day", async () => {
    const now = new Date();
    expect(await scheduleNightlyBatches(now)).toBe(4);
    expect(await scheduleNightlyBatches(now)).toBe(0);
    const d = await db();
    const batches = await d.select().from(curieQuestionBatches);
    expect(batches).toHaveLength(4);
    for (const b of batches) expect((await jobFor(b.id))?.status).toBe("queued");
    // Tomorrow, batches still waiting to run or be reviewed hold their unit back too.
    expect(await scheduleNightlyBatches(new Date(now.getTime() + 86400_000))).toBe(0);
  });

  it("runs the local stand-in when the question role has no key", async () => {
    const b = await batchFor(RATES, "student");
    await runQuestionBatchJob(await jobFor(b.id));
    const d = await db();
    const [done] = await d.select().from(curieQuestionBatches).where(eq(curieQuestionBatches.id, b.id));
    expect(done).toMatchObject({ status: "done", model: "local" });
    expect(done.kept).toBeGreaterThanOrEqual(3);
    const qs = await d.select().from(curieQuestions).where(eq(curieQuestions.batchId, b.id));
    expect(qs.filter((x) => x.checkStatus === "passed")).toHaveLength(done.kept);
    expect(qs.every((x) => x.reviewState !== "approved")).toBe(true);
    expect(qs.some((x) => x.kitId === "CHEM-901")).toBe(true);
    const calls = await d.select().from(curieAiCalls).where(eq(curieAiCalls.role, "questions"));
    expect(calls.some((c) => c.mode === "local")).toBe(true);

    const tb = await batchFor(RATES, "teacher");
    await runQuestionBatchJob(await jobFor(tb.id));
    const tqs = await d.select().from(curieQuestions).where(and(eq(curieQuestions.batchId, tb.id), eq(curieQuestions.checkStatus, "passed")));
    expect(tqs.length).toBeGreaterThanOrEqual(3);
    expect(tqs.every((x) => /^(Warm-up|Exit ticket|Discussion): /.test(x.question))).toBe(true);
  });

  it("live batch: drops bad questions, keeps good ones, and sends only unit, audience and catalog text", async () => {
    process.env.CURIE_KEY_QUESTIONS = "test-key";
    process.env.CURIE_MODEL_QUESTIONS = "test-model";
    const bodies: { messages: { role: string; content: string }[]; response_format?: unknown }[] = [];
    setTransportForTests(async (_url, init) => {
      const body = JSON.parse(String(init.body)) as (typeof bodies)[number];
      bodies.push(body);
      if (body.messages[0].content.startsWith("Solve each")) {
        const asked = (JSON.parse(body.messages[1].content) as { questions: { i: number; question: string }[] }).questions;
        return nvidiaReply({ answers: asked.map((x) => ({ i: x.i, answer: TRUE_ANSWERS[x.question] ?? "no idea" })) });
      }
      return nvidiaReply({ questions: LIVE_QUESTIONS });
    });
    const b = await batchFor(MOLES, "student");
    await runQuestionBatchJob(await jobFor(b.id));

    const d = await db();
    const [done] = await d.select().from(curieQuestionBatches).where(eq(curieQuestionBatches.id, b.id));
    expect(done).toMatchObject({ status: "done", model: "test-model", kept: 3, dropped: 5 });
    const rows = await d.select().from(curieQuestions).where(eq(curieQuestions.batchId, b.id));
    const passed = rows.filter((r) => r.checkStatus === "passed").map((r) => r.question);
    expect(passed.sort()).toEqual([LIVE_QUESTIONS[0].question, LIVE_QUESTIONS[1].question, LIVE_QUESTIONS[2].question].sort());
    const failed = rows.filter((r) => r.checkStatus === "failed");
    expect(failed).toHaveLength(5);
    expect(failed.every((r) => r.reviewState === "rejected")).toBe(true);
    expect(rows.find((r) => r.question === LIVE_QUESTIONS[1].question)!.kitId).toBeNull(); // CHEM-999 isn't a kit
    expect(rows.find((r) => r.question === LIVE_QUESTIONS[0].question)!.kitId).toBe("CHEM-902");

    // Two calls: the batch, then the re-check of the three non-discussion questions that passed the checks.
    expect(bodies).toHaveLength(2);
    expect(bodies[0].response_format).toEqual({ type: "json_object" });
    expect(JSON.parse(bodies[0].messages[1].content)).toEqual({
      unit: { course: "HS Chemistry", standard: "HS-PS1-7" },
      audience: "student",
      count: 8,
      kits: [{ kit_id: "CHEM-902", name: "Counting Moles Kit", topics: ["moles", "molar mass", "stoichiometry"], summary: "Students weigh samples and convert grams to moles." }],
    });
    expect((JSON.parse(bodies[1].messages[1].content) as { questions: unknown[] }).questions).toHaveLength(3);
    const sent = JSON.stringify(bodies);
    for (const s of [...SECRETS, classId, orgId, teacherId]) expect(sent).not.toContain(s);
    expect(sent).not.toMatch(/@/);

    // Staff see the dropped ones with a reason.
    const detail = await batchDetail(b.id);
    const recheck = detail!.questions.find((x) => x.question === LIVE_QUESTIONS[7].question)!;
    expect(recheck.reasons).toEqual(["the model's re-check gave a different answer"]);
    expect(detail!.questions.find((x) => x.question === LIVE_QUESTIONS[4].question)!.reasons.join()).toMatch(/balanced/);
  });

  it("builds the prompt from the unit and catalog alone, styled per audience", async () => {
    const [rates] = await activeUnits();
    const [sys, user] = buildPrompt(rates, "teacher");
    expect(sys.content).toMatch(/Warm-up/);
    expect(sys.content).toMatch(/Exit ticket/);
    expect(Object.keys(JSON.parse(user.content))).toEqual(["unit", "audience", "count", "kits"]);
    expect(buildPrompt(rates, "student")[0].content).toMatch(/no experiments at home/);
  });

  const student = (): Actor => ({ type: "student", key: "l:test", orgId, classId });
  const teacher = (): Actor => ({ type: "teacher", key: `t:${teacherId}`, orgId, teacherId });
  const guest: Actor = { type: "guest", key: "guest", orgId: null };

  it("guests get the fixed sample set without keys; nothing unapproved is served", async () => {
    const g = await questionsFor(guest);
    expect(g.source).toBe("sample");
    expect(g.questions.map((x) => x.id)).toEqual(SAMPLE_QUESTIONS.map((s) => s.id));
    expect(g.questions.every((x) => !("answer_key" in x) && !("explanation" in x))).toBe(true);

    // Nothing is approved yet: a student falls back to the fixed set too.
    const s = await questionsFor(student());
    expect(s.source).toBe("sample");
    expect(s.units[0]).toBe(RATES);
    expect(s.questions.every((x) => x.sample)).toBe(true);
  });

  it("serves approved questions per audience: students without keys, teachers with keys and kit ids", async () => {
    const sb = await batchFor(RATES, "student");
    const tb = await batchFor(RATES, "teacher");
    expect(await reviewBatch(staff, sb.id, "approve")).toMatchObject({ ok: true, state: "approved" });
    expect(await reviewBatch(staff, tb.id, "approve")).toMatchObject({ ok: true });
    const d = await db();
    // A pending question in the same unit must never be served.
    const [pending] = await d.insert(curieQuestions).values({ unitKey: RATES, course: "HS Chemistry", ngssPe: "HS-PS1-5", audience: "student", qtype: "short_answer", question: "Pending question?", answerKey: "x", explanation: "x", reviewState: "pending" }).returning();

    const now = new Date("2026-12-04T12:00:00Z");
    const s = await questionsFor(student(), { now });
    expect(s.source).toBe("unit");
    expect(s.questions.length).toBeGreaterThanOrEqual(3);
    expect(s.questions.length).toBeLessThanOrEqual(5);
    expect(s.questions.every((x) => x.unit_key === RATES && !x.sample)).toBe(true);
    expect(s.questions.some((x) => x.id === pending.id)).toBe(false);
    for (const x of s.questions) {
      expect(x).not.toHaveProperty("answer_key");
      expect(x).not.toHaveProperty("explanation");
    }
    // Same day, same selection.
    expect((await questionsFor(student(), { now })).questions.map((x) => x.id)).toEqual(s.questions.map((x) => x.id));
    const approved = await d.select({ id: curieQuestions.id }).from(curieQuestions).where(eq(curieQuestions.reviewState, "approved"));
    const ok = new Set(approved.map((a) => a.id));
    expect(s.questions.every((x) => ok.has(x.id))).toBe(true);

    const t = await questionsFor(teacher(), { now });
    expect(t.source).toBe("unit");
    expect(t.questions.length).toBeGreaterThanOrEqual(3);
    expect(t.questions.every((x) => typeof x.answer_key === "string" && typeof x.explanation === "string" && x.use)).toBe(true);
    expect(t.questions.some((x) => x.kit_id === "CHEM-901" && x.kit_name === "Reaction Rates Kit")).toBe(true);
    expect(t.questions.every((x) => !/^(Warm-up|Exit ticket|Discussion):/.test(x.question))).toBe(true);

    // ?unit= for a unit with no approved teacher questions: general teacher questions fill in.
    const other = await questionsFor(teacher(), { now, unit: MOLES });
    expect(other.units).toEqual([MOLES]);

    const admin = await questionsFor({ type: "school_admin", key: "t:x", orgId }, { now });
    expect(admin.questions.length).toBeGreaterThanOrEqual(3);
    expect(admin.questions.every((x) => !("answer_key" in x))).toBe(true);

    const st = await questionsFor({ type: "staff", key: "s:x", orgId: null }, { unit: MOLES });
    expect(st.questions.some((x) => x.check_status === "failed")).toBe(true);
    expect(st.questions.every((x) => typeof x.answer_key === "string")).toBe(true);
  });

  it("checks a learner's answer without giving the key", async () => {
    const d = await db();
    const [mc] = await d.select().from(curieQuestions).where(and(eq(curieQuestions.unitKey, RATES), eq(curieQuestions.audience, "student"), eq(curieQuestions.qtype, "multiple_choice"), eq(curieQuestions.reviewState, "approved")));
    const right = await checkAnswer(student(), mc.id, mc.answerKey);
    expect(right).toMatchObject({ correct: true });
    expect(right!.explanation.length).toBeGreaterThan(0);
    expect(right).not.toHaveProperty("answer_key");
    const wrong = mc.choices!.find((c) => c !== mc.answerKey)!;
    expect(await checkAnswer(student(), mc.id, wrong)).toMatchObject({ correct: false });

    const [disc] = await d.select().from(curieQuestions).where(and(eq(curieQuestions.unitKey, RATES), eq(curieQuestions.audience, "student"), eq(curieQuestions.qtype, "discussion"), eq(curieQuestions.reviewState, "approved")));
    expect(await checkAnswer(student(), disc.id, "anything")).toMatchObject({ correct: null });

    expect(await checkAnswer(guest, "sample-6", "298.2 K")).toMatchObject({ correct: true });
    expect(await checkAnswer(guest, "sample-6", "298.2")).toMatchObject({ correct: false, hint: "units" });
    expect(await checkAnswer(guest, mc.id, mc.answerKey)).toBeNull(); // guests only check the public set

    // Students can't check pending, failed or teacher-audience questions.
    const [pending] = await d.select().from(curieQuestions).where(eq(curieQuestions.reviewState, "pending")).limit(1);
    expect(await checkAnswer(student(), pending.id, "x")).toBeNull();
    const [failed] = await d.select().from(curieQuestions).where(eq(curieQuestions.checkStatus, "failed")).limit(1);
    expect(await checkAnswer(student(), failed.id, failed.answerKey)).toBeNull();
    const [tq] = await d.select().from(curieQuestions).where(and(eq(curieQuestions.audience, "teacher"), eq(curieQuestions.reviewState, "approved"))).limit(1);
    expect(await checkAnswer(student(), tq.id, tq.answerKey)).toBeNull();
    expect(await checkAnswer(student(), "not-a-uuid", "x")).toBeNull();
  });

  it("single-question review: failed questions can't be approved; rejected ones disappear", async () => {
    const d = await db();
    const [failed] = await d.select().from(curieQuestions).where(eq(curieQuestions.checkStatus, "failed")).limit(1);
    expect(await reviewQuestion(staff, failed.id, "approve")).toEqual({ error: "failed_check" });
    const before = await questionsFor(student(), { now: new Date("2026-12-04T12:00:00Z") });
    const target = before.questions[0];
    expect(await reviewQuestion(staff, target.id, "reject")).toMatchObject({ ok: true, state: "rejected" });
    const after = await questionsFor(student(), { now: new Date("2026-12-04T12:00:00Z") });
    expect(after.questions.some((x) => x.id === target.id)).toBe(false);
  });

  it("staff can draft a batch for a unit; unknown units are refused", async () => {
    const b = await draftBatch(staff, MOLES, "teacher");
    expect(b).toMatchObject({ unitKey: MOLES, audience: "teacher", status: "queued" });
    expect((await jobFor(b!.id))?.status).toBe("queued");
    expect(await draftBatch(staff, "HS Chemistry|HS-PS1-1", "student")).toBeNull(); // retired kit's unit
  });

  it("serves nothing AI-made when the school or district has AI off", async () => {
    const d = await db();
    await d.insert(curieAiOrgSettings).values({ orgId, aiEnabled: false });
    const s = await questionsFor(student());
    expect(s).toMatchObject({ off: "org", questions: [] });
    await d.delete(curieAiOrgSettings).where(eq(curieAiOrgSettings.orgId, orgId));
  });

  it("only staff may review questions", async () => {
    expect(actorCan(student(), "questions.review")).toBe(false);
    expect(actorCan(student(), "questions.read")).toBe(true);
    await expect(authorize(student(), "questions.review")).rejects.toBeInstanceOf(CurieError);
    await expect(authorize(teacher(), "questions.review")).rejects.toMatchObject({ code: "forbidden" });
    await expect(authorize(guest, "questions.review")).rejects.toMatchObject({ code: "forbidden" });
    await expect(authorize(student(), "integrator.lesson", "lookup")).rejects.toMatchObject({ code: "forbidden" });
    await expect(authorize(SYSTEM_ACTOR, "questions.review")).resolves.toBeUndefined();
  });
});
