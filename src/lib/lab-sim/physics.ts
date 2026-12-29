import { F, K, R, T0, type Rx, type System } from "./system";

// Pure functions on amounts (mol, indexed by System slots). No state is kept here.

/** Water vapor pressure over pure water, atm (Antoine: 1 to 100 °C, then 99 to 374 °C). */
export const pWater = (t: number) => (t <= 100 ? Math.pow(10, 8.07131 - 1730.63 / (233.426 + t)) : Math.pow(10, 8.14019 - 1810.94 / (244.485 + t))) / 760;
/** °C at which water boils under this pressure */
export const boilWater = (atm: number) => { const l = Math.log10(Math.max(1e-6, atm) * 760); return l <= Math.log10(760.1) ? 1730.63 / (8.07131 - l) - 233.426 : 1810.94 / (8.14019 - l) - 244.485; };
/** Ion product of water: Harned & Owen, fitted 0 to 60 °C, within 0.02 of measured pKw up to 100 °C. */
export const pKw = (t: number) => 4470.99 / K(t) - 6.0875 + 0.01706 * K(t);
export const DH_WATER = 55.815; // kJ/mol, H2O to H+ + OH-

export const pKaAt = (pKa: number, dHa: number | undefined, t: number) => pKa + (dHa === undefined ? 0 : ((dHa * 1000) / (Math.LN10 * R)) * (1 / K(t) - 1 / T0));

/** K at a temperature: van 't Hoff, with the heat-capacity term when every gas and solid has one. */
export function lnK(r: Rx, t: number): number {
  if (r.Kat) return Math.log(r.Kat(t));
  const T = K(t);
  let v = Math.log(r.K!);
  if (r.dH !== null) v += ((r.dH * 1000) / R) * (1 / T0 - 1 / T);
  if (r.dCp) v += (r.dCp / R) * (Math.log(T / T0) + T0 / T - 1);
  return v;
}

/** Litres of liquid */
export function liquidL(s: System, n: ArrayLike<number>): number {
  let v = 0;
  for (const i of s.liquids) v += (n[i] * s.M[i]) / (s.info[i].density ?? 1) / 1000;
  return v;
}

/**
 * Proton transfer at equilibrium. Finds the one pH at which charge balances, then shares every acid family out at that
 * pH. Changes `n` in place; keeps every element and the total charge exactly. Returns [H+] in mol/L, or 0 without water.
 */
export function speciate(s: System, n: Float64Array, t: number, guess = 0): number {
  const V = liquidL(s, n), { H, OH, W } = s;
  if (n[W] < 1e-7 || V <= 0) return 0;
  let Q = n[H] - n[OH], water = n[W] + n[OH];
  const tot: number[] = [], Ka: number[][] = [];
  for (const f of s.fams) {
    let sum = 0;
    for (let k = 0; k < f.m.length; k++) { const c = n[f.m[k]]; sum += c; Q += s.z[f.m[k]] * c; water += f.wc[k] * c; }
    tot.push(Math.max(0, sum));
    Ka.push(sum > 0 ? f.pKa.map((p, k) => Math.pow(10, -pKaAt(p, f.dHa[k], t))) : []);
  }
  // f(h) = charge at h minus the charge that must be there: rises with h
  const Kw = Math.pow(10, -pKw(t));
  const charge = (h: number) => {
    let q = V * (h - Kw / h) - Q;
    for (let j = 0; j < s.fams.length; j++) if (tot[j] > 0) {
      const f = s.fams[j];
      let term = 1, sum = 1, zs = s.z[f.m[0]];
      for (let k = 0; k < Ka[j].length; k++) { term *= Ka[j][k] / h; sum += term; zs += s.z[f.m[k + 1]] * term; }
      q += (tot[j] * zs) / sum;
    }
    return q;
  };
  let lo = Math.log(1e-16), hi = Math.log(100), x = guess > 0 ? Math.log(guess) : Math.log(1e-7), fx = charge(Math.exp(x));
  if (guess > 0) { // tighten the bracket around the last answer
    const d = 0.05, a = x - d, b = x + d;
    if (charge(Math.exp(a)) < 0) lo = a; if (charge(Math.exp(b)) > 0) hi = b;
  }
  for (let it = 0; it < 200 && hi - lo > 1e-14; it++) {
    if (fx > 0) hi = x; else lo = x;
    const e = 1e-6, slope = (charge(Math.exp(x + e)) - fx) / e, nx = x - fx / slope;
    const next = slope > 0 && nx > lo && nx < hi ? nx : (lo + hi) / 2;
    if (Math.abs(next - x) < 1e-13) { x = next; break; }
    x = next;
    fx = charge(Math.exp(x));
    if (fx === 0) break;
  }
  const h = Math.exp(x);
  for (let j = 0; j < s.fams.length; j++) {
    const f = s.fams[j];
    if (!(tot[j] > 0)) { for (const i of f.m) n[i] = 0; continue; }
    const terms = [1];
    for (const k of Ka[j]) terms.push((terms[terms.length - 1] * k) / h);
    const sum = terms.reduce((a, b) => a + b, 0);
    terms.forEach((v, k) => { n[f.m[k]] = (tot[j] * v) / sum; water -= (f.wc[k] * tot[j] * v) / sum; });
  }
  // H+ and OH-: take the larger from V*c and the other from the charge balance, so charge is kept to rounding.
  let rest = Q;
  for (const f of s.fams) for (const i of f.m) rest -= s.z[i] * n[i];
  const small = (V * Kw) / h, big = V * h;
  if (big >= small) { n[OH] = small; n[H] = rest + small > 0 ? rest + small : big; } else { n[H] = big; n[OH] = big - rest > 0 ? big - rest : small; }
  n[W] = water - n[OH];
  return h;
}

/** kJ held in proton transfers, measured from the fully protonated acids and liquid water. */
export function protonHeat(s: System, n: ArrayLike<number>): number {
  let h = DH_WATER * n[s.OH];
  for (const f of s.fams) { let sum = 0; for (let k = 1; k < f.m.length; k++) { sum += f.dHa[k - 1] ?? 0; h += sum * n[f.m[k]]; } }
  return h;
}

/** Ionic strength, mol/L */
export function ionicStrength(s: System, n: ArrayLike<number>, V: number): number {
  if (V <= 0) return 0;
  let i2 = 0;
  for (const i of s.aq) i2 += s.z[i] * s.z[i] * n[i];
  return i2 / 2 / V;
}

/** Solve A x = b (small, dense), in place. */
export function solve(A: number[][], b: number[]): number[] {
  const m = b.length;
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (p !== c) { [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]]; }
    if (Math.abs(A[c][c]) < 1e-300) continue;
    for (let r = c + 1; r < m; r++) { const k = A[r][c] / A[c][c]; if (k) { for (let j = c; j < m; j++) A[r][j] -= k * A[c][j]; b[r] -= k * b[c]; } }
  }
  for (let c = m - 1; c >= 0; c--) { for (let j = c + 1; j < m; j++) b[c] -= A[c][j] * b[j]; b[c] = Math.abs(A[c][c]) < 1e-300 ? 0 : b[c] / A[c][c]; }
  return b;
}

/**
 * Integrates dy/dt = f(y) from 0 to h with ROS2, an L-stable Rosenbrock method, so fast and slow reactions can run
 * together. Step size follows the error. `scale` is the size of y that matters.
 */
export function ros2(f: (y: number[]) => number[], y0: number[], h: number, scale: number[], tol = 1e-5): number[] {
  const g = 1 - Math.SQRT1_2, m = y0.length;
  let y = y0.slice(), t = 0, dt = h;
  for (let count = 0; t < h * (1 - 1e-12) && count < 4000; count++) {
    dt = Math.min(dt, h - t);
    const f0 = f(y), J: number[][] = Array.from({ length: m }, () => new Array<number>(m));
    for (let j = 0; j < m; j++) {
      const d = Math.max(1e-7 * scale[j], 1e-14), yj = y.slice();
      yj[j] += d;
      const fj = f(yj);
      for (let i = 0; i < m; i++) J[i][j] = (fj[i] - f0[i]) / d;
    }
    for (;;) {
      const A = () => J.map((row, i) => row.map((v, j) => (i === j ? 1 : 0) - g * dt * v));
      const k1 = solve(A(), f0.slice()), y1 = y.map((v, i) => v + dt * k1[i]), f1 = f(y1), k2 = solve(A(), f1.map((v, i) => v - 2 * k1[i]));
      let err = 0;
      for (let i = 0; i < m; i++) err = Math.max(err, Math.abs(dt * 0.5 * (k1[i] + k2[i])) / (tol * scale[i] + 1e-15));
      if (err <= 1 || dt < h * 1e-9) { y = y.map((v, i) => v + dt * (1.5 * k1[i] + 0.5 * k2[i])); t += dt; dt *= Math.min(5, 0.9 / Math.sqrt(Math.max(err, 1e-4))); break; }
      dt *= Math.max(0.1, 0.9 / Math.sqrt(err));
    }
  }
  return y;
}

/** Electrode potential of a metal and its ion, V against the standard hydrogen electrode (Nernst). */
export const nernst = (E0: number, electrons: number, ionM: number, t: number) => E0 + ((R * K(t)) / (electrons * F)) * Math.log(ionM);
