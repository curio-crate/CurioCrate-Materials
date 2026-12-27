import { labSpec, type LabSpec } from "@/lib/lab-studio/spec";
import type { Sim } from "@/lib/lab-sim";

type Loose = Record<string, unknown>;
/** Builds a lab from short objects: [id, kind, contents, extra]. */
export function lab(objects: [string, string, unknown[]?, Loose?][], extra: Loose = {}): LabSpec {
  return labSpec.parse({ v: 1, mode: "visual", title: "Test", objects: objects.map(([id, kind, contents = [], more = {}], i) => ({ id, kind, label: id, x: 50 + ((i * 90) % 900), y: 400, contents, ...more })), ...extra });
}
export const aq = (sp: string, qty: number, M?: number) => ({ sp, phase: "aq", qty, unit: "mL", ...(M !== undefined && { M }) });
export const solid = (sp: string, qty: number, unit = "g") => ({ sp, phase: "s", qty, unit });
export const gas = (sp: string, qty: number, unit = "mol") => ({ sp, phase: "g", qty, unit });
export function value(sim: Sim, id: string): number {
  const r = sim.read(id);
  if (!r.ok) throw new Error(`${id}: ${r.reason}`);
  return r.value;
}
export function run(sim: Sim, seconds: number, dt = 0.5) {
  for (let t = 0; t < seconds - 1e-9; t += dt) sim.step(dt);
}
