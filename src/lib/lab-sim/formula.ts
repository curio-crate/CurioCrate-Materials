// Reads chemical formulas: "Ca(OH)2", "CuSO4·5H2O", "SO4^2-", "Fe^3+", "[Cu(NH3)4]^2+".

/** IUPAC conventional atomic weights, g/mol */
export const ATOMIC: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.95, K: 39.098, Ca: 40.078,
  Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Ga: 69.723, Ge: 72.63, As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224,
  Nb: 92.906, Mo: 95.95, Ru: 101.07, Rh: 102.91, Pd: 106.42, Ag: 107.87, Cd: 112.41, In: 114.82, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.9, Xe: 131.29, Cs: 132.91, Ba: 137.33, La: 138.91, Ce: 140.12, Nd: 144.24, Sm: 150.36, Eu: 151.96,
  Gd: 157.25, W: 183.84, Os: 190.23, Ir: 192.22, Pt: 195.08, Au: 196.97, Hg: 200.59, Tl: 204.38, Pb: 207.2, Bi: 208.98, Th: 232.04, U: 238.03,
};

export type Parsed = { elements: Record<string, number>; charge: number; molarMass: number };

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-" };

/** Returns null when it can't be read (unknown element, unbalanced brackets, stray characters). */
export function parseFormula(input: string): Parsed | null {
  let str = input.trim().replace(/[₀-₉]/g, (c) => String(SUB.indexOf(c)));
  str = str.replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, (run) => "^" + [...run].map((c) => SUP[c] ?? "").join(""));
  str = str.replace(/−/g, "-").replace(/\s+/g, "");
  if (!str) return null;
  let charge = 0;
  // ^2-, ^-, ^3+, ^+2; or a bare trailing + or -
  const m = str.match(/\^(?:(\d*)([+-])|([+-])(\d+))$/) ?? str.match(/(?!^)()([+-])$/);
  if (m) {
    const n = m[1] || m[4] || "1", sign = m[2] || m[3];
    charge = Number(n) * (sign === "+" ? 1 : -1);
    str = str.slice(0, m.index);
  }
  const elements: Record<string, number> = {};
  for (const part of str.split(/[·•*.]/)) {
    const lead = part.match(/^(\d+)(.+)$/), times = lead ? Number(lead[1]) : 1;
    const got = readGroup(lead ? lead[2] : part);
    if (!got) return null;
    for (const [el, n] of Object.entries(got)) elements[el] = (elements[el] ?? 0) + n * times;
  }
  const names = Object.keys(elements);
  if (!names.length) return null;
  return { elements, charge, molarMass: names.reduce((s, el) => s + ATOMIC[el] * elements[el], 0) };
}

function readGroup(str: string): Record<string, number> | null {
  const stack: Record<string, number>[] = [{}], close: string[] = [];
  let i = 0;
  const digits = () => {
    const d = str.slice(i).match(/^\d+/);
    if (!d) return 1;
    i += d[0].length;
    return Number(d[0]);
  };
  while (i < str.length) {
    const c = str[i];
    if (c === "(" || c === "[") {
      stack.push({});
      close.push(c === "(" ? ")" : "]");
      i++;
    } else if (c === ")" || c === "]") {
      if (close.pop() !== c) return null;
      i++;
      const n = digits(), inner = stack.pop()!, outer = stack[stack.length - 1];
      for (const [el, k] of Object.entries(inner)) outer[el] = (outer[el] ?? 0) + k * n;
    } else {
      const el = str.slice(i).match(/^[A-Z][a-z]?/);
      if (!el) return null;
      const name = ATOMIC[el[0]] ? el[0] : ATOMIC[el[0][0]] && el[0].length === 1 ? el[0][0] : null;
      if (!name) return null;
      i += name.length;
      const n = digits();
      if (n === 0) return null;
      const top = stack[stack.length - 1];
      top[name] = (top[name] ?? 0) + n;
    }
  }
  return close.length || !Object.keys(stack[0]).length ? null : stack[0];
}

/** "SO4^2-" to "SO₄²⁻". */
export function prettyFormula(f: string): string {
  const [body, ch] = f.split("^");
  const sup = (s: string) => [...s].map((c) => (c === "+" ? "⁺" : c === "-" ? "⁻" : "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] ?? c)).join("");
  return body.replace(/([A-Za-z)\]])(\d+)/g, (_, a: string, d: string) => a + [...d].map((c) => SUB[Number(c)]).join("")) + (ch ? sup(ch) : "");
}
