/* eslint-disable */
/* Pondera particle view. Units: the lens is a circle of radius 100. */
(function () {
  'use strict';
  const A = window.Art, M = (window.Mol = {}), TAU = Math.PI * 2;
  /* element: [colour, radius] */
  const E = (M.E = { H: ['#FFFFFF', 6.4], O: ['#E2493B', 9.6], C: ['#47526B', 10], N: ['#3F6FE0', 9.8], Na: ['#8C63C9', 10.5], Cl: ['#35A853', 13], Ca: ['#E39A2D', 12.5], Zn: ['#7E8FA8', 11.5], Cu: ['#C9743A', 11.5], Fe: ['#A7603F', 11.5], Al: ['#AEB9CB', 11], S: ['#E8C52E', 12], Si: ['#C6A06B', 11.5], e: ['#F5B23B', 4], X: ['#2F5BEA', 13], Mg: ['#6BB58A', 11] });
  /* molecule: atoms [el, x, y], name, charge q, r = collision radius */
  const T = (M.T = {
    H2O: { a: [['H', -9, 6.5], ['H', 9, 6.5], ['O', 0, 0]], name: 'H₂O', r: 14 },
    H3O: { a: [['H', -10, 6], ['H', 10, 6], ['H', 0, -12], ['O', 0, 0]], name: 'H₃O⁺', q: '+', r: 16 },
    H: { a: [['H', 0, 0]], name: 'H⁺', q: '+', r: 9 },
    OH: { a: [['H', 11, 4], ['O', 0, 0]], name: 'OH⁻', q: '−', r: 13 },
    CO2: { a: [['O', -15, 0], ['O', 15, 0], ['C', 0, 0]], name: 'CO₂', r: 20 },
    O2: { a: [['O', -7, 0], ['O', 7, 0]], name: 'O₂', r: 15 },
    N2: { a: [['N', -7, 0], ['N', 7, 0]], name: 'N₂', r: 15 },
    H2: { a: [['H', -5, 0], ['H', 5, 0]], name: 'H₂', r: 11 },
    H2O2: { a: [['H', -14, -8], ['H', 14, 8], ['O', -7.5, 0], ['O', 7.5, 0]], name: 'H₂O₂', r: 18 },
    HCO3: { a: [['H', 21, 14], ['O', 0, -14], ['O', -13, 8], ['O', 13, 8], ['C', 0, 0]], name: 'HCO₃⁻', q: '−', r: 23 },
    CO3: { a: [['O', 0, -14], ['O', -13, 8], ['O', 13, 8], ['C', 0, 0]], name: 'CO₃²⁻', q: '2−', r: 22 },
    H2CO3: { a: [['H', 21, 14], ['H', -21, 14], ['O', 0, -14], ['O', -13, 8], ['O', 13, 8], ['C', 0, 0]], name: 'H₂CO₃', r: 24 },
    Na: { a: [['Na', 0, 0]], name: 'Na⁺', q: '+', r: 13 }, Cl: { a: [['Cl', 0, 0]], name: 'Cl⁻', q: '−', r: 15 }, Ca: { a: [['Ca', 0, 0]], name: 'Ca²⁺', q: '2+', r: 15 },
    Zn2: { a: [['Zn', 0, 0]], name: 'Zn²⁺', q: '2+', r: 14 }, Cu2: { a: [['Cu', 0, 0]], name: 'Cu²⁺', q: '2+', r: 14 }, Fe2: { a: [['Fe', 0, 0]], name: 'Fe²⁺', q: '2+', r: 14 }, Al3: { a: [['Al', 0, 0]], name: 'Al³⁺', q: '3+', r: 14 },
    Zn: { a: [['Zn', 0, 0]], name: 'Zn', r: 13 }, Cu: { a: [['Cu', 0, 0]], name: 'Cu', r: 13 }, Fe: { a: [['Fe', 0, 0]], name: 'Fe', r: 13 }, Al: { a: [['Al', 0, 0]], name: 'Al', r: 13 },
    e: { a: [['e', 0, 0]], name: 'e⁻', q: '−', r: 5 },
    SO4: { a: [['O', 0, -15], ['O', -14, 4], ['O', 14, 4], ['O', 3, 15], ['S', 0, 0]], name: 'SO₄²⁻', q: '2−', r: 24 },
    CaCO3: { a: [['O', 0, -14], ['O', -13, 8], ['O', 13, 8], ['C', 0, 0], ['Ca', 0, 22]], name: 'CaCO₃', r: 26 },
    ethanol: { a: [['H', -24, 9], ['H', -20, -11], ['H', -4, -16], ['H', 27, 0], ['C', -13, 0], ['C', 1, -5], ['O', 15, 1]], name: 'Ethanol', r: 26 },
    isopropanol: { a: [['H', -24, 14], ['H', -24, -6], ['H', 24, 14], ['H', 24, -6], ['H', 10, -23], ['C', -14, 5], ['C', 14, 5], ['C', 0, -2], ['O', 0, -16]], name: 'Isopropanol', r: 28 },
    acetic: { a: [['H', -22, 8], ['H', -20, -10], ['H', 25, 9], ['C', -11, 0], ['O', 8, -13], ['C', 4, 0], ['O', 15, 8]], name: 'CH₃COOH', r: 26 },
    acetate: { a: [['H', -22, 8], ['H', -20, -10], ['C', -11, 0], ['O', 8, -13], ['C', 4, 0], ['O', 13, 9]], name: 'CH₃COO⁻', q: '−', r: 25 },
    paraffin: { a: [['C', -40, 4], ['C', -28, -4], ['C', -16, 4], ['C', -4, -4], ['C', 8, 4], ['C', 20, -4], ['C', 32, 4], ['H', -42, 15], ['H', -28, -16], ['H', -16, 16], ['H', -4, -16], ['H', 8, 16], ['H', 20, -16], ['H', 34, 15]], name: 'Paraffin', r: 32 },
    sugar: { a: [['C', -20, 6], ['C', -8, 12], ['C', -8, -8], ['O', -20, -8], ['O', 0, 2], ['C', 10, 10], ['C', 20, 4], ['C', 14, -8], ['O', 24, -10], ['H', -30, 10], ['H', -6, 23], ['H', 28, 12], ['H', 8, -18]], name: 'Sugar', r: 30 },
    citric: { a: [['C', -16, 0], ['C', 0, 0], ['C', 16, 0], ['O', -26, -8], ['O', -24, 10], ['O', 0, -14], ['O', 26, -8], ['O', 24, 10], ['H', -34, 14], ['H', 34, 14], ['H', 0, 13]], name: 'Citric acid', r: 32 },
    citrate: { a: [['C', -16, 0], ['C', 0, 0], ['C', 16, 0], ['O', -26, -8], ['O', -24, 10], ['O', 0, -14], ['O', 26, -8], ['O', 24, 10]], name: 'Citrate³⁻', q: '3−', r: 30 },
    SiO2: { a: [['Si', 0, 0], ['O', 14, 0], ['O', 0, 14]], name: 'SiO₂', r: 18 }
  });
  const sprites = {};
  function sprite(el, px) {
    const k = el + '|' + px; if (sprites[k]) return sprites[k]; const c = document.createElement('canvas'), n = Math.ceil(px * 2 + 4); c.width = c.height = n; const g = c.getContext('2d'), col = E[el][0], m = n / 2;
    g.beginPath(); g.arc(m, m, px, 0, TAU); g.fillStyle = A.rad(g, m, m, 0, px * 1.08, [[0, A.light(col, 0.75)], [0.35, A.light(col, 0.12)], [0.75, el === 'H' ? '#E6EBF5' : col], [1, el === 'H' ? '#A9B5CC' : A.dark(col, 0.42)]], m - px * 0.38, m - px * 0.42); g.fill();
    return (sprites[k] = c);
  }
  let pxScale = 1; M.setScale = (s) => { pxScale = Math.max(0.5, Math.round(s * 4) / 4); };
  M.atom = (g, el, x, y, r) => { const px = Math.max(1, Math.round(r * pxScale)), s = sprite(el, px), d = (r * (s.width / 2)) / px; g.drawImage(s, x - d, y - d, d * 2, d * 2); };
  /* Draw one molecule at (x, y). o: { a: angle, s: scale, alpha } */
  M.draw = (g, type, x, y, o) => {
    o = o || {}; const t = T[type]; if (!t) return; g.save(); if (o.alpha !== undefined) g.globalAlpha *= o.alpha; g.translate(x, y); const s = o.s || 1; if (s !== 1) g.scale(s, s); if (o.a) g.rotate(o.a);
    for (const at of t.a) M.atom(g, at[0], at[1], at[2], E[at[0]][1]);
    if (t.q) { if (o.a) g.rotate(-o.a); const one = t.a.length === 1; A.text(g, t.q, one ? 0 : (t.r || 10) * 0.72, one ? 0.6 : -(t.r || 10) * 0.72, { fixed: true, size: type === 'e' ? 9 : one ? 13 : 14, weight: 600, color: one && type !== 'H' && type !== 'e' ? '#fff' : A.C.ink, halo: one ? null : true, haloW: 4 }); }
    g.restore();
  };
  /* Particle simulation.
     Mol.sim({ n: {H2O: 14, Na: 3}, T: 25, mode: 'liquid'|'gas'|'solid', box: [x0,y0,x1,y1], hbonds: true, lattice: [[type,x,y], ...] }) */
  M.sim = (o) => {
    const S = { T: o.T === undefined ? 25 : o.T, mode: o.mode || 'liquid', box: o.box || [-104, -104, 104, 104], list: [], flashes: [], hbonds: !!o.hbonds, t: 0, speed: o.speed || 1, reactions: 0 };
    const rnd = (a, b) => a + Math.random() * (b - a);
    const add = (S.add = (type, p) => { p = p || {}; const b = S.box, sp = 26; const m = { type, x: p.x === undefined ? rnd(b[0], b[2]) : p.x, y: p.y === undefined ? rnd(b[1], b[3]) : p.y, a: p.a === undefined ? rnd(0, TAU) : p.a, vx: p.vx === undefined ? rnd(-sp, sp) : p.vx, vy: p.vy === undefined ? rnd(-sp, sp) : p.vy, va: rnd(-1.4, 1.4), f: p.f === undefined ? 0 : p.f, mode: p.mode || null, home: p.home || null, s: p.s || 1, ph: rnd(0, TAU), dying: false, tag: p.tag }; S.list.push(m); return m; });
    S.count = (type) => S.list.reduce((c, m) => c + (m.type === type && !m.dying ? 1 : 0), 0);
    /* Ease the number of a species toward n; extra ones fade out */
    S.set = (type, n) => { n = Math.max(0, Math.round(n)); let c = S.count(type); while (c < n) { add(type); c++; } if (c > n) for (let i = S.list.length - 1; i >= 0 && c > n; i--) { const m = S.list[i]; if (m.type === type && !m.dying && !m.home && !m.busy) { m.dying = true; c--; } } };
    Object.keys(o.n || {}).forEach((k) => { for (let i = 0; i < o.n[k]; i++) add(k, { f: 1 }); });
    (o.lattice || []).forEach((l) => add(l[0], { x: l[1], y: l[2], home: [l[1], l[2]], a: l[3] || 0, mode: 'solid', f: 1 }));
    /* Bring the nearest set of reactants together and turn them into products. Returns false if they are not there. */
    S.react = (from, to) => {
      const free = S.list.filter((m) => !m.dying && !m.busy && m.f > 0.8), first = free.filter((m) => m.type === from[0]); if (!first.length) return false; const a = first[(Math.random() * first.length) | 0], set = [a];
      for (let i = 1; i < from.length; i++) { let best = null, bd = 1e9; free.forEach((m) => { if (m.type !== from[i] || set.includes(m)) return; const d = (m.x - a.x) ** 2 + (m.y - a.y) ** 2; if (d < bd) { bd = d; best = m; } }); if (!best) return false; set.push(best); }
      const lim = 62, cx = a.home ? a.x : A.clamp(set.reduce((s, m) => s + m.x, 0) / set.length, -lim, lim), cy = a.home ? a.y : A.clamp(set.reduce((s, m) => s + m.y, 0) / set.length, -lim, lim); set.forEach((m) => { m.busy = { x: cx, y: cy, t: 0, x0: m.x, y0: m.y }; });
      S.flashes.push({ x: cx, y: cy, t: -0.55, set, to }); return true;
    };
    S.update = (dt) => {
      dt = Math.min(dt, 0.05); S.t += dt; const k = Math.sqrt(Math.max(30, S.T + 273.15) / 298) * S.speed, hot = Math.pow(Math.max(0.1, (S.T + 273.15) / 298), 3), L = S.list, b = S.box;
      for (let i = 0; i < L.length; i++) {
        const m = L[i]; m.f += ((m.dying ? 0 : 1) - m.f) * Math.min(1, dt * 5);
        if (m.busy) { m.busy.t += dt; const u = A.smooth(m.busy.t / 0.55); m.x = A.lerp(m.busy.x0, m.busy.x, u); m.y = A.lerp(m.busy.y0, m.busy.y, u); continue; }
        const mode = m.mode || S.mode;
        if (mode === 'solid' && m.home) { const am = 1.5 * hot; m.x = m.home[0] + Math.sin(S.t * 13 + m.ph) * am; m.y = m.home[1] + Math.cos(S.t * 11.3 + m.ph * 1.7) * am; continue; }
        const mr = T[m.type].r * m.s;
        if (mode === 'gas') { m.x += m.vx * dt * k * 3.2; m.y += m.vy * dt * k * 3.2; m.a += m.va * dt * k * 1.6; }
        else {
          m.vx += rnd(-1, 1) * 260 * dt * k; m.vy += rnd(-1, 1) * 260 * dt * k; const v = Math.hypot(m.vx, m.vy), mx = 34 * k; if (v > mx) { m.vx *= mx / v; m.vy *= mx / v; } m.x += m.vx * dt * hot ** 0.5; m.y += m.vy * dt * hot ** 0.5; m.va += rnd(-1, 1) * 8 * dt; m.va = A.clamp(m.va, -1.6, 1.6); m.a += m.va * dt * k;
          for (let j = i + 1; j < L.length; j++) { const n = L[j]; if (n.busy) continue; const nm = n.mode || S.mode; const dx = n.x - m.x, dy = n.y - m.y, R = (mr + T[n.type].r * n.s) * 0.98, d2 = dx * dx + dy * dy; if (d2 < R * R && d2 > 0.01) { const d = Math.sqrt(d2), p = ((R - d) / d) * 0.32; if (nm !== 'solid') { n.x += dx * p; n.y += dy * p; m.x -= dx * p; m.y -= dy * p; } else { m.x -= dx * p * 2; m.y -= dy * p * 2; } } }
        }
        if (o.walls) { if (m.x < b[0] + mr) { m.x = b[0] + mr; m.vx = Math.abs(m.vx); } if (m.x > b[2] - mr) { m.x = b[2] - mr; m.vx = -Math.abs(m.vx); } if (m.y < b[1] + mr) { m.y = b[1] + mr; m.vy = Math.abs(m.vy); } if (m.y > b[3] - mr) { m.y = b[3] - mr; m.vy = -Math.abs(m.vy); } }
        else { const p = mr + 4, w = b[2] - b[0] + 2 * p, h = b[3] - b[1] + 2 * p; if (m.x < b[0] - p) m.x += w; if (m.x > b[2] + p) m.x -= w; if (m.y < b[1] - p) m.y += h; if (m.y > b[3] + p) m.y -= h; }
      }
      for (const f of S.flashes) { const was = f.t; f.t += dt; if (was < 0 && f.t >= 0) { S.reactions++; f.set.forEach((m) => { m.gone = true; }); f.to.forEach((ty, i) => { const an = (i / f.to.length) * TAU + 0.4; add(ty, { x: f.x + Math.cos(an) * 9, y: f.y + Math.sin(an) * 9, vx: Math.cos(an) * 46, vy: Math.sin(an) * 46, f: 0.7 }); }); } }
      S.list = L.filter((m) => !m.gone && !(m.dying && m.f < 0.03)); S.flashes = S.flashes.filter((f) => f.t < 0.5);
    };
    S.draw = (g) => {
      if (S.hbonds) { const P = S.list.filter((m) => m.type === 'H2O' || m.type === 'ethanol' || m.type === 'isopropanol'); g.save(); g.setLineDash([3, 4]); g.lineWidth = 2; g.strokeStyle = 'rgba(47,91,234,.62)'; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], d = Math.hypot(a.x - b.x, a.y - b.y), R = (T[a.type].r + T[b.type].r) * 1.28; if (d < R) { g.globalAlpha = Math.min(a.f, b.f) * A.clamp((R - d) / 7, 0, 1); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } } g.restore(); }
      for (const f of S.flashes) if (f.t > 0) { const u = f.t / 0.5; g.strokeStyle = `rgba(245,178,59,${1 - u})`; g.lineWidth = 5 * (1 - u) + 1; g.beginPath(); g.arc(f.x, f.y, 12 + u * 30, 0, TAU); g.stroke(); }
      for (const m of S.list) M.draw(g, m.type, m.x, m.y, { a: m.a, s: m.s * (0.5 + 0.5 * m.f), alpha: m.f });
    };
    /* species present, for the key */
    S.species = () => { const u = []; S.list.forEach((m) => { if (!m.dying && !u.includes(m.type)) u.push(m.type); }); return u; };
    return S;
  };
  /* A square lattice for solids: Mol.grid(['Na','Cl'], cols, rows, spacing, x0, y0) alternates types */
  M.grid = (types, cols, rows, d, x0, y0) => { const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([types[(r + c) % types.length], x0 + c * d, y0 + r * d]); return out; };
})();
