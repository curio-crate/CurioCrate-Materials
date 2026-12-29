/*
 * The fixed, public sample set of home screen questions (docs/curie-ai/plan.pdf: guests get "a fixed, public sample
 * set, cached, with no live calls"; school admins see it when there are no approved student questions yet).
 * Written by hand, not generated. Every item also passes question-check (tests/curie-ai-questions.test.ts), so keep
 * the chemistry plainly correct and the wording safe for students.
 */

export type SampleQuestion = {
  /** Stable id: the answer-check endpoint accepts it like a cached question's id. */
  id: string;
  type: "multiple_choice" | "short_answer" | "discussion";
  question: string;
  choices: string[] | null;
  answer_key: string;
  explanation: string;
  /** A general chemistry standard the item fits (for labelling only). */
  ngss_pe: string;
};

export const SAMPLE_QUESTIONS: readonly SampleQuestion[] = [
  {
    id: "sample-1",
    type: "multiple_choice",
    question: "Which particle in an atom has a negative charge?",
    choices: ["Proton", "Neutron", "Electron", "Nucleus"],
    answer_key: "Electron",
    explanation: "Electrons carry a negative charge. Protons are positive and neutrons have no charge; the nucleus holds the protons and neutrons.",
    ngss_pe: "HS-PS1-1",
  },
  {
    id: "sample-2",
    type: "multiple_choice",
    question: "What is the chemical formula for water?",
    choices: ["H2O", "HO2", "H2O2", "OH"],
    answer_key: "H2O",
    explanation: "Each water molecule has two hydrogen atoms bonded to one oxygen atom. H2O2 is hydrogen peroxide, a different substance.",
    ngss_pe: "HS-PS1-1",
  },
  {
    id: "sample-3",
    type: "short_answer",
    question: "How many atoms are in one molecule of carbon dioxide, CO2?",
    choices: null,
    answer_key: "3",
    explanation: "One carbon atom and two oxygen atoms: 1 + 2 = 3 atoms.",
    ngss_pe: "HS-PS1-1",
  },
  {
    id: "sample-4",
    type: "multiple_choice",
    question: "Which equation is balanced?",
    choices: ["H2 + O2 → H2O", "2H2 + O2 → 2H2O", "H2 + 2O2 → 2H2O", "2H2 + 2O2 → H2O"],
    answer_key: "2H2 + O2 → 2H2O",
    explanation: "Both sides have 4 hydrogen atoms and 2 oxygen atoms, so mass is conserved.",
    ngss_pe: "HS-PS1-7",
  },
  {
    id: "sample-5",
    type: "short_answer",
    question: "What is the molar mass of water, H2O? Use H = 1.008 g/mol and O = 16.00 g/mol.",
    choices: null,
    answer_key: "18.02 g/mol",
    explanation: "2 × 1.008 + 16.00 = 18.016, which rounds to 18.02 g/mol (two decimal places, like 16.00).",
    ngss_pe: "HS-PS1-7",
  },
  {
    id: "sample-6",
    type: "short_answer",
    question: "Convert 25.0 °C to kelvin.",
    choices: null,
    answer_key: "298.2 K",
    explanation: "Add 273.15 to the Celsius temperature: 25.0 + 273.15 = 298.15, which rounds to 298.2 K (one decimal place, like 25.0).",
    ngss_pe: "HS-PS3-4",
  },
  {
    id: "sample-7",
    type: "multiple_choice",
    question: "At 25 °C, a solution has a pH of 3. Is it acidic, neutral or basic?",
    choices: ["Acidic", "Neutral", "Basic"],
    answer_key: "Acidic",
    explanation: "At 25 °C a pH below 7 is acidic, 7 is neutral, and above 7 is basic.",
    ngss_pe: "HS-PS1-6",
  },
  {
    id: "sample-8",
    type: "discussion",
    question: "Why do we wear goggles in the lab, even when we use only small amounts of chemicals?",
    choices: null,
    answer_key: "",
    explanation: "A splash can happen with any amount, and eyes are easily hurt. Goggles protect them every time.",
    ngss_pe: "HS-PS1-2",
  },
];
