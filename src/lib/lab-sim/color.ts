import type { System } from "./system";
import type { SpeciesInfo } from "./types";

// Colors for the bench. They show what is there; readings never come from them.

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hex = (c: RGB) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as RGB;
const WATER = rgb("#8FC1EE");

export const drawColor = (s: SpeciesInfo) => s.color ?? "#EEF1F6";

/** Indicator color at a pH and how strong it is (0: colorless). */
export function indicatorAt(ramp: [number, string | null][], pH: number): { color: string; strength: number } {
  let i = 0;
  while (i < ramp.length - 1 && pH > ramp[i + 1][0]) i++;
  const a = ramp[i], b = ramp[Math.min(i + 1, ramp.length - 1)], t = b[0] === a[0] ? 0 : Math.max(0, Math.min(1, (pH - a[0]) / (b[0] - a[0])));
  if (a[1] === null && b[1] === null) return { color: "#ffffff", strength: 0 };
  if (a[1] === null) return { color: b[1]!, strength: t };
  if (b[1] === null) return { color: a[1], strength: 1 - t };
  return { color: hex(mix(rgb(a[1]), rgb(b[1]), t)), strength: 1 };
}

export function liquidColor(s: System, n: ArrayLike<number>, V: number, h: number): { hex: string; opacity: number } {
  if (V <= 0) return { hex: "#8fc1ee", opacity: 0 };
  let sum: RGB = [0, 0, 0], w = 0, clear = 1;
  const put = (color: string, k: number) => { const c = rgb(color), x = k * k * 3 + k; sum = [sum[0] + c[0] * x, sum[1] + c[1] * x, sum[2] + c[2] * x]; w += x; clear *= 1 - Math.min(0.96, k); };
  let starch = 0, iodine = 0;
  for (const i of s.aq) {
    const c = n[i] / V, info = s.info[i];
    if (c < 1e-12) continue;
    if (info.id === "starch") starch = c;
    if (info.id === "I2_aq" || info.id === "I3_m") iodine += c;
    if (info.indicator) { const at = indicatorAt(info.indicator, h > 0 ? -Math.log10(h) : 7); if (at.strength > 0.01) put(at.color, at.strength * 0.85); }
    else if (info.color && info.tint) { const k = 1 - Math.exp(-c / info.tint); if (k > 0.004) put(info.color, k); }
  }
  for (const i of s.liquids) if (i !== s.W && s.info[i].color && n[i] * s.M[i] > 0.01 && s.info[i].id === "Br2") put(s.info[i].color!, 0.9);
  if (starch > 0 && iodine > 5e-6) put("#1C1B52", Math.min(0.98, 0.5 + iodine / 2e-4));
  const strength = 1 - clear;
  return { hex: hex(w ? mix(WATER, mix([255, 255, 255], [sum[0] / w, sum[1] / w, sum[2] / w], Math.min(1, 0.35 + strength)), Math.min(1, strength * 3)) : WATER), opacity: 0.36 + 0.52 * strength };
}
