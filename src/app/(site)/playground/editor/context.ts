"use client";

import { createContext, useContext } from "react";
import { APPARATUS, REACTIONS, speciesOf, type SpeciesInfo } from "@/lib/lab-sim";
import type { Issue, LabSpec, Quantity } from "@/lib/lab-studio/spec";
import type { Option } from "./fields";

export type Section = "bench" | "chemistry" | "data" | "steps" | "questions" | "notes" | "about" | "code" | "checks" | "team";

export type EditorCtx = {
  spec: LabSpec;
  /** Changes the lab. Edits with the same tag close together are one undo step. */
  edit: (next: LabSpec | ((s: LabSpec) => LabSpec), tag?: string) => void;
  selected: string | null;
  select: (id: string | null) => void;
  open: (section: Section) => void;
  issues: Issue[];
  readOnly: boolean;
};

export const Editor = createContext<EditorCtx | null>(null);
export function useEditor() {
  const c = useContext(Editor);
  if (!c) throw new Error("useEditor outside the lab editor");
  return c;
}

// ---------- Choices built from the current lab ----------

export const objectOptions = (s: LabSpec): Option[] => s.objects.map((o) => ({ value: o.id, label: o.label || o.id }));

export const containers = (s: LabSpec): Option[] => s.objects.filter((o) => APPARATUS[o.kind]?.holds?.length).map((o) => ({ value: o.id, label: o.label || o.id }));

export const instruments = (s: LabSpec): Option[] =>
  s.objects.filter((o) => APPARATUS[o.kind]?.measures).map((o) => ({ value: o.id, label: `${o.label || o.id}${APPARATUS[o.kind].measures!.unit ? ` (${APPARATUS[o.kind].measures!.unit})` : ""}` }));

export const stepOptions = (s: LabSpec): Option[] => s.steps.map((st, i) => ({ value: st.id, label: `Step ${i + 1}: ${st.say.slice(0, 40)}` }));

/** Quantities a graph or table can show, as "time", "instrument:ph1", "param:temp". */
export const quantityOptions = (s: LabSpec): Option[] => [
  { value: "time", label: "Time (s)" },
  ...instruments(s).map((o) => ({ value: `instrument:${o.value}`, label: o.label, group: "Instruments" })),
  ...s.params.map((p) => ({ value: `param:${p.id}`, label: p.unit ? `${p.label} (${p.unit})` : p.label, group: "Controls" })),
];
export const quantityKey = (q: Quantity) => (q.q === "time" ? "time" : `${q.q}:${q.id}`);
export const toQuantity = (key: string): Quantity => {
  const [q, id] = key.split(":");
  return q === "instrument" ? { q, id } : q === "param" ? { q, id } : { q: "time" };
};
export const quantityLabel = (s: LabSpec, q: Quantity) => (q.q === "time" ? "Time" : ((q.q === "instrument" ? s.objects : s.params).find((x) => x.id === q.id)?.label ?? q.id));

export function speciesList(s: LabSpec): SpeciesInfo[] {
  return Object.values(speciesOf(s)).sort((a, b) => a.name.localeCompare(b.name));
}

export const reactionLabel = (s: LabSpec, id: string) => s.reactions.find((r) => r.id === id)?.label || REACTIONS[id]?.label || id;

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻" };
/** "SO4^2-" → "SO₄²⁻" */
export function prettyFormula(f: string) {
  const [body, charge = ""] = f.split("^");
  return body.replace(/(?<=[A-Za-z)\]])\d+/g, (d) => [...d].map((c) => SUB[Number(c)]).join("")) + [...charge].map((c) => SUP[c] ?? c).join("");
}
