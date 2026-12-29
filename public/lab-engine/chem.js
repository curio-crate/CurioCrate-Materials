/* eslint-disable */
/* Pondera chemistry helpers. SI-ish: mol, L, atm, °C unless stated. */
(function () {
  'use strict';
  const C = (window.Chem = {});
  C.R = 0.082057; /* L atm / mol K */ C.RJ = 8.314; C.F = 96485; C.cw = 4.184; /* J/g°C */ C.Kw = 1.0e-14;
  C.K = (t) => t + 273.15;
  C.M = { H2O: 18.015, CO2: 44.009, NaHCO3: 84.007, Na2CO3: 105.988, CaCO3: 100.087, CaCl2: 110.98, citric: 192.124, H2O2: 34.015, O2: 31.998, NaCl: 58.44, CaOH2: 74.093, HAc: 60.052, ethanol: 46.069, isopropanol: 60.096, NaHSO4: 120.06, Al: 26.982, Zn: 65.38, Fe: 55.845, Cu: 63.546, H2: 2.016, sucrose: 342.3 };
  C.pKa = { carbonic: [6.35, 10.33], acetic: [4.76], citric: [3.13, 4.76, 6.40], bisulfate: [1.99], btb: [7.1], boric: [9.24] };
  C.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* Ideal gas volume in litres */
  C.gasL = (n, T, P) => (n * C.R * C.K(T)) / (P || 1);
  /* Water vapour pressure, atm (Antoine, 1 to 100 °C) */
  C.pH2O = (T) => Math.pow(10, 8.07131 - 1730.63 / (233.426 + T)) / 760;
  C.waterDensity = (T) => 1 - ((T + 288.9414) * Math.pow(T - 3.9863, 2)) / (508929.2 * (T + 68.12963));
  /* Henry's law for CO2, mol/L/atm, van 't Hoff from 25 °C */
  C.kH_CO2 = (T) => 0.0334 * Math.exp(2400 * (1 / C.K(T) - 1 / 298.15));
  /* Fractions [H_nA ... A^n-] of an acid at a given pH */
  C.alphas = (pH, pKas) => { const H = Math.pow(10, -pH), t = [1]; pKas.forEach((p, i) => t.push((t[i] * Math.pow(10, -p)) / H)); const s = t.reduce((a, b) => a + b, 0); return t.map((v) => v / s); };
  /* Solve pH by charge balance.
     strong: net strong charge in mol/L (+ for Na+, K+, 2×Ca2+; minus for Cl-, etc.)
     acids: [{ C: total mol/L, pKas: [...], z0: charge of the fully protonated form (default 0) }] */
  C.solvePH = (strong, acids) => {
    let lo = -1, hi = 15;
    const f = (pH) => { let q = strong + Math.pow(10, -pH) - Math.pow(10, pH - 14); for (const a of acids) { const al = C.alphas(pH, a.pKas); for (let i = 0; i < al.length; i++) q += a.C * al[i] * ((a.z0 || 0) - i); } return q; };
    for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; f(m) > 0 ? (lo = m) : (hi = m); }
    return (lo + hi) / 2;
  };
  /* Least-squares line { m, b, r2 }. origin: force through (0,0). */
  C.fit = (pts, origin) => {
    const n = pts.length; if (n < (origin ? 1 : 2)) return null; let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0; pts.forEach((p) => { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; syy += p[1] * p[1]; });
    let m, b; if (origin) { m = sxy / sxx; b = 0; } else { const d = n * sxx - sx * sx; if (!d) return null; m = (n * sxy - sx * sy) / d; b = (sy - m * sx) / n; }
    const my = sy / n; let sr = 0, st = 0; pts.forEach((p) => { sr += Math.pow(p[1] - m * p[0] - b, 2); st += Math.pow(p[1] - my, 2); }); return { m, b, r2: st ? 1 - sr / st : 1 };
  };
  C.sig = (v, n) => (v === 0 || !isFinite(v) ? String(v) : Number(v.toPrecision(n || 3)).toString());
})();
