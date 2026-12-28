import type { z } from "zod";
import type { labSpec } from "../spec";

// Visual labs a designer can start from. Everything here runs in the built-in simulation.
type Draft = z.input<typeof labSpec>;
const NGSS = (code: string, title: string) => ({ framework: "NGSS" as const, code, title });
const AP = (code: string, title: string) => ({ framework: "AP" as const, code, title });

const titration: Draft = {
  v: 1, mode: "visual", title: "Acid-base titration", summary: "Add 0.100 M base from a burette and find the concentration of an acid from the pH curve.",
  bigIdea: "At the equivalence point, the moles of base added equal the moles of acid you started with.",
  goals: ["Read a titration curve and find its equivalence point.", "Work out an unknown concentration from volumes."], minutes: 30,
  standards: [NGSS("HS-PS1-7", "Conservation of atoms and mass in reactions"), AP("8.5", "Acid-Base Titrations")],
  safety: { ppe: ["Goggles", "Gloves", "Apron"], notices: [{ level: "caution", text: "Dilute acid and base irritate skin and eyes. Rinse splashes with water." }] },
  libraryReactions: ["neutralization"],
  objects: [
    { id: "burette", kind: "burette", label: "0.100 M NaOH", x: 470, y: 400, target: "flask", contents: [{ sp: "NaOH", phase: "aq", qty: 50, unit: "mL", M: 0.1 }], movable: false },
    { id: "flask", kind: "beaker", label: "25.0 mL acid", x: 470, y: 400, contents: [{ sp: "HCl", phase: "aq", qty: 25, unit: "mL", M: 0.1 }], movable: false },
    { id: "meter", kind: "ph_meter", label: "pH meter", x: 516, y: 390, target: "flask", movable: false },
    { id: "added", kind: "volume_readout", label: "Base added", x: 240, y: 395, target: "burette", config: { shows: "out" }, movable: false },
  ],
  displays: [
    { id: "curve", kind: "graph", title: "Titration curve", x: { q: "instrument", id: "added" }, y: [{ of: { q: "instrument", id: "meter" }, label: "pH" }], live: true, xLabel: "Base added", yLabel: "pH" },
    { id: "data", kind: "table", title: "my table", cols: [{ of: { q: "instrument", id: "added" }, label: "Base added" }, { of: { q: "instrument", id: "meter" }, label: "pH" }] },
  ],
  steps: [
    { id: "first", say: "Read the pH, then record it.", note: "The beaker holds 25.0 mL of hydrochloric acid.", done: { when: "rows", id: "data", atLeast: 1 } },
    { id: "add", say: "Add 20 mL of base.", hint: "Watch how little the pH changes at first.", point: { object: "burette" }, done: { when: "transferred", from: "burette", to: "flask", atLeast: 20 } },
    { id: "slow", say: "Go slowly until the pH passes 7.", hint: "Use the small button when the pH starts to climb.", point: { object: "burette" }, done: { when: "reading", id: "meter", op: ">=", value: 7 } },
  ],
  questions: [
    { id: "conc", kind: "number", ask: "The acid was 25.0 mL and the base 0.100 M. What was the acid's concentration?", hint: "Moles of acid equal moles of base at the equivalence point.", unit: "M", answer: 0.1, tolPct: 5, why: "25.0 mL of 0.100 M base matched 25.0 mL of acid, so the acid was 0.100 M." },
    { id: "why", kind: "choice", ask: "Why does the pH jump near the equivalence point?", options: [{ text: "Almost no acid is left to use up the added base.", ok: true, why: "Each new drop of base now changes the balance of H⁺ and OH⁻ a lot." }, { text: "The base gets stronger.", ok: false, why: "Its concentration in the burette never changes." }, { text: "The flask is getting full.", ok: false, why: "Volume changes the pH only slightly." }] },
  ],
  takeaway: "The jump in the curve marks the point where acid and base match exactly.",
};

const calorimetry: Draft = {
  v: 1, mode: "visual", title: "Heat of neutralization", summary: "Mix an acid and a base in a foam cup and measure the heat released.",
  bigIdea: "Forming water from H⁺ and OH⁻ releases energy, and the solution warms up.",
  goals: ["Measure a temperature change in a calorimeter.", "Calculate heat with q = mcΔT."], minutes: 25,
  standards: [NGSS("HS-PS1-4", "Energy changes in reactions"), AP("6.4", "Heat Capacity and Calorimetry")],
  safety: { ppe: ["Goggles", "Gloves"], notices: [{ level: "caution", text: "1.0 M acid and base are corrosive. Rinse splashes with water." }] },
  libraryReactions: ["neutralization"],
  objects: [
    { id: "cup", kind: "foam_cup", label: "Foam cup: 50 mL HCl", x: 560, y: 400, contents: [{ sp: "HCl", phase: "aq", qty: 50, unit: "mL", M: 1 }], movable: false },
    { id: "base", kind: "small_beaker", label: "50 mL NaOH", x: 300, y: 400, contents: [{ sp: "NaOH", phase: "aq", qty: 50, unit: "mL", M: 1 }], config: { pour: 50 } },
    { id: "therm", kind: "thermometer", label: "Thermometer", x: 574, y: 392, target: "cup", movable: false },
  ],
  displays: [
    { id: "temp", kind: "graph", title: "Temperature", x: { q: "time" }, y: [{ of: { q: "instrument", id: "therm" }, label: "Cup" }], live: true, yLabel: "Temperature" },
    { id: "data", kind: "table", title: "my table", cols: [{ of: { q: "time" }, label: "Time" }, { of: { q: "instrument", id: "therm" }, label: "Temperature" }] },
  ],
  steps: [
    { id: "start", say: "Record the starting temperature.", done: { when: "rows", id: "data", atLeast: 1 } },
    { id: "mix", say: "Pour the base into the cup.", point: { object: "base", to: "cup" }, done: { when: "transferred", from: "base", to: "cup", atLeast: 50 } },
    { id: "peak", say: "Record the highest temperature.", done: { when: "rows", id: "data", atLeast: 2 } },
  ],
  questions: [{ id: "sign", kind: "choice", ask: "What does the rise in temperature tell you?", options: [{ text: "The reaction released energy to the water.", ok: true, why: "That makes it exothermic." }, { text: "The reaction took in energy.", ok: false, why: "Then the water would have cooled." }] }],
  takeaway: "Neutralizing a strong acid releases about 56 kJ for every mole of water formed.",
};

const rate: Draft = {
  v: 1, mode: "visual", title: "Temperature and reaction rate", summary: "Mix thiosulfate and acid at different temperatures and compare how fast the solution clouds.",
  bigIdea: "Particles that move faster collide more often and with more energy, so reactions speed up.",
  goals: ["Describe how temperature changes a reaction's rate.", "Explain the change using collisions."], minutes: 30,
  standards: [NGSS("HS-PS1-5", "Temperature, concentration and reaction rate"), AP("5.5", "Collision Model")],
  safety: { ppe: ["Goggles", "Gloves"], notices: [{ level: "caution", text: "This makes a little sulfur dioxide. Work where the air moves, and tell your teacher if you have asthma." }] },
  ambient: { tempC: 22, pressureAtm: 1, speed: 5 }, libraryReactions: ["thiosulfate_acid"],
  objects: [
    { id: "flask", kind: "beaker", label: "Thiosulfate, 50 mL", x: 520, y: 400, contents: [{ sp: "Na2S2O3", phase: "aq", qty: 50, unit: "mL", M: 0.15 }], movable: false },
    { id: "acid", kind: "cylinder", label: "2 M HCl", x: 300, y: 400, contents: [{ sp: "HCl", phase: "aq", qty: 10, unit: "mL", M: 2 }], config: { pour: 10 } },
    { id: "therm", kind: "thermometer", label: "Thermometer", x: 534, y: 392, target: "flask", movable: false },
  ],
  params: [{ id: "temp", label: "Thiosulfate temperature", kind: "slider", unit: "°C", min: 10, max: 60, step: 1, value: 22, bind: { to: "object", id: "flask", field: "tempC" } }],
  steps: [
    { id: "pour", say: "Pour the acid into the thiosulfate.", point: { object: "acid", to: "flask" }, done: { when: "transferred", from: "acid", to: "flask", atLeast: 10 } },
    { id: "watch", say: "Watch the solution turn cloudy.", note: "Then press Reset and try a warmer start.", done: { when: "time", atLeast: 60 } },
  ],
  questions: [{ id: "why", kind: "choice", ask: "Why is it faster when warm?", options: [{ text: "More collisions have enough energy to react.", ok: true, why: "That share grows quickly with temperature." }, { text: "There are more particles.", ok: false, why: "The amounts are the same." }] }],
  takeaway: "Warmer particles collide harder and more often, so the reaction finishes sooner.",
};

export const VISUAL: Record<string, Draft> = { titration, calorimetry, rate };
