/* eslint-disable */
/* Pondera art library. Everything is drawn in world units on a 2D canvas.
   Light comes from the upper left. (x, y) is the bottom centre of an object standing on the bench. */
(function () {
  'use strict';
  const A = (window.Art = {});
  const TAU = Math.PI * 2;

  /* ---------- colour ---------- */
  A.C = {
    blue: '#2F5BEA', curium: '#3A6ABC', sky: '#5083CB', spark: '#F5B23B', ink: '#10223F',
    mist: '#DCE4F5', paper: '#F7F5EF', white: '#FFFFFF', ink2: '#4A5A78', line: '#C9D3E8',
    s1: '#2F5BEA', s2: '#D0621A', s3: '#12917C', s4: '#A83A9E', good: '#12805F', bad: '#C2361F',
    water: '#8FC1EE', glassEdge: '#4A6CA8'
  };
  const clamp = (A.clamp = (v, a, b) => (v < a ? a : v > b ? b : v));
  const lerp = (A.lerp = (a, b, t) => a + (b - a) * t);
  A.map = (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a), 0, 1);
  A.smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const cache = {};
  const rgb = (A.rgb = (c) => {
    if (Array.isArray(c)) return c;
    if (cache[c]) return cache[c];
    let m, out = [0, 0, 0, 1];
    if (c[0] === '#') {
      const h = c.length === 4 ? c.slice(1).split('').map((k) => k + k).join('') : c.slice(1);
      out = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length > 6 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
    } else if ((m = c.match(/[\d.]+/g))) out = [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]];
    return (cache[c] = out);
  });
  const css = (A.css = (r, a) => `rgba(${r[0] | 0},${r[1] | 0},${r[2] | 0},${a === undefined ? (r[3] === undefined ? 1 : r[3]) : a})`);
  A.alpha = (c, a) => css(rgb(c), a);
  A.mix = (c1, c2, t) => {
    const a = rgb(c1), b = rgb(c2); t = clamp(t, 0, 1);
    return css([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]);
  };
  A.light = (c, t) => { const r = rgb(c); return css([lerp(r[0], 255, t), lerp(r[1], 255, t), lerp(r[2], 255, t), r[3]]); };
  A.dark = (c, t) => { const r = rgb(c); return css([lerp(r[0], 12, t), lerp(r[1], 24, t), lerp(r[2], 58, t), r[3]]); };
  A.ramp = (stops, v) => {
    if (v <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) return A.mix(stops[i - 1][1], stops[i][1], (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
    return stops[stops.length - 1][1];
  };
  /* Bromothymol blue: yellow below 6.0, green near 7, blue above 7.6 */
  A.btb = (pH) => A.ramp([[5.8, '#F2C81E'], [6.5, '#B9C92B'], [7.0, '#3FA85A'], [7.4, '#1C86A0'], [7.8, '#1F5FD0']], pH);
  A.btbName = (pH) => (pH < 6.2 ? 'yellow' : pH < 6.8 ? 'yellow-green' : pH < 7.2 ? 'green' : pH < 7.6 ? 'blue-green' : 'blue');
  /* Universal pH strip */
  A.universal = (pH) => A.ramp([[1, '#D8342B'], [3, '#EE7A2E'], [4, '#F2A33A'], [5, '#F2C93C'], [6, '#C9CF45'], [7, '#6DB656'], [8, '#2E9C7B'], [9, '#2779B8'], [10, '#3558B0'], [12, '#57379A'], [14, '#42206F']], pH);

  /* ---------- type ---------- */
  A.minSize = 0; /* set by the stage so canvas text never drops below about 12 screen pixels */
  A.sans = 'Jost, "Century Gothic", Futura, "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
  A.serif = 'Fraunces, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
  A.font = (size, weight, fam) => `${weight || 500} ${size}px ${fam === 'serif' ? A.serif : A.sans}`;
  A.text = (g, str, x, y, o) => {
    o = o || {};
    g.save();
    g.font = A.font(Math.max(o.size || 16, o.fixed ? 0 : A.minSize), o.weight, o.family);
    g.textAlign = o.align || 'center'; g.textBaseline = o.base || 'middle';
    if (o.halo) { g.lineJoin = 'round'; g.lineWidth = o.haloW || 5; g.strokeStyle = o.halo === true ? 'rgba(255,255,255,.85)' : o.halo; g.strokeText(str, x, y); }
    g.fillStyle = o.color || A.C.ink; g.fillText(str, x, y);
    g.restore();
  };
  /* White rounded label, optionally with a leader line to (o.tx, o.ty). Returns its width. */
  A.tag = (g, str, x, y, o) => {
    o = o || {};
    const size = Math.max(o.size || 16, A.minSize), padX = o.padX || 11, h = size + 13;
    g.save();
    g.font = A.font(size, o.weight || 500);
    const sub = o.sub ? ' ' + o.sub : '';
    const w1 = g.measureText(str).width; const w = w1 + padX * 2 + (sub ? g.measureText(sub).width : 0) + (o.swatch ? size + 4 : 0);
    const lx = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    if (o.tx !== undefined) {
      const sx = clamp(o.tx, lx + 10, lx + w - 10);
      g.strokeStyle = A.alpha(A.C.ink, 0.45); g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx, y); g.lineTo(o.tx, o.ty); g.stroke();
      g.fillStyle = A.C.ink; g.beginPath(); g.arc(o.tx, o.ty, 2.6, 0, TAU); g.fill();
    }
    g.shadowColor = 'rgba(16,34,63,.16)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
    g.fillStyle = o.bg || 'rgba(255,255,255,.96)'; A.rr(g, lx, y - h / 2, w, h, h / 2); g.fill();
    g.shadowColor = 'transparent';
    let cx = lx + padX;
    if (o.swatch) { g.fillStyle = o.swatch; g.strokeStyle = 'rgba(16,34,63,.35)'; g.lineWidth = 1; g.beginPath(); g.arc(cx + size / 2 - 2, y, size / 2 - 1, 0, TAU); g.fill(); g.stroke(); cx += size + 4; }
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = o.color || A.C.ink; g.fillText(str, cx, y + 1);
    if (sub) { g.fillStyle = A.C.ink2; g.fillText(sub, cx + w1, y + 1); }
    g.restore();
    return w;
  };

  /* ---------- primitives ---------- */
  const rr = (A.rr = (g, x, y, w, h, r) => {
    r = Math.min(Math.max(0, r), Math.abs(w) / 2, Math.abs(h) / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  });
  const ell = (A.ell = (g, x, y, rx, ry, a, b, ccw) => { g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, a === undefined ? 0 : a, b === undefined ? TAU : b, !!ccw); });
  const lin = (A.lin = (g, x0, y0, x1, y1, stops) => { const k = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s) => k.addColorStop(s[0], s[1])); return k; });
  const rad = (A.rad = (g, x, y, r0, r1, stops, fx, fy) => { const k = g.createRadialGradient(fx === undefined ? x : fx, fy === undefined ? y : fy, Math.max(0, r0), x, y, Math.max(0.01, r1)); stops.forEach((s) => k.addColorStop(s[0], s[1])); return k; });
  /* Seeded random, so textures do not shimmer between frames */
  A.rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  /* Contact shadow on the bench. tint adds a soft coloured caustic, as light does through a coloured liquid. */
  A.shadow = (g, x, y, rx, o) => {
    o = o || {}; const ry = rx * (o.k || 0.2), a = o.a === undefined ? 0.3 : o.a;
    g.save(); g.translate(x + rx * 0.16, y + ry * 0.18); g.scale(1, ry / rx);
    g.fillStyle = rad(g, 0, 0, 0, rx * 1.35, [[0, `rgba(28,44,84,${a})`], [0.6, `rgba(28,44,84,${a * 0.62})`], [1, 'rgba(28,44,84,0)']]);
    g.beginPath(); g.arc(0, 0, rx * 1.35, 0, TAU); g.fill(); g.restore();
    if (o.tint) {
      g.save(); g.translate(x + rx * 1.05, y + ry * 0.55); g.scale(1, 0.24);
      g.fillStyle = rad(g, 0, 0, 0, rx * 1.05, [[0, A.alpha(o.tint, 0.38)], [0.5, A.alpha(o.tint, 0.16)], [1, A.alpha(o.tint, 0)]]);
      g.beginPath(); g.arc(0, 0, rx * 1.05, 0, TAU); g.fill(); g.restore();
    }
  };
  A.metal = (g, x0, x1, base) => { base = base || '#B9C2D0'; return lin(g, x0, 0, x1, 0, [[0, A.dark(base, 0.28)], [0.14, A.light(base, 0.35)], [0.3, A.light(base, 0.78)], [0.48, base], [0.75, A.dark(base, 0.12)], [0.92, A.light(base, 0.3)], [1, A.dark(base, 0.35)]]); };

  /* ---------- background ---------- */
  /* Drawn in screen pixels. hy is the back edge of the bench. */
  A.scene = (g, W, H, hy, s, o) => {
    o = o || {}; const wall = o.wall || ['#B7CBEF', '#DDE7FA'], top = o.bench || ['#EDEBE6', '#FBFAF6'];
    g.fillStyle = lin(g, 0, 0, 0, hy, [[0, wall[0]], [1, wall[1]]]); g.fillRect(0, 0, W, hy + 1);
    /* window light */
    g.save(); g.beginPath(); g.rect(0, 0, W, hy); g.clip();
    const lw = 210 * s;
    for (let i = 0; i < 2; i++) {
      const x = W * 0.1 + i * lw * 1.16;
      g.fillStyle = lin(g, x, 0, x + lw * 0.8, hy, [[0, 'rgba(255,255,255,.34)'], [1, 'rgba(255,255,255,.03)']]);
      g.beginPath(); g.moveTo(x + lw * 0.45, -10); g.lineTo(x + lw * 1.4, -10); g.lineTo(x + lw * 0.95 - hy * 0.32, hy); g.lineTo(x - hy * 0.32, hy); g.closePath(); g.fill();
    }
    /* far shelf, tone on tone */
    const sy = hy - 214 * s; g.globalAlpha = 0.36;
    const tone = A.mix(wall[0], '#7F9CD6', 0.34), tone2 = A.mix(wall[0], '#7F9CD6', 0.2);
    const R = A.rng(o.seed || 7); let x = W * 0.02 - 20 * s;
    g.fillStyle = tone; rr(g, -20, sy, W + 40, 9 * s, 2); g.fill();
    g.fillStyle = tone2; g.fillRect(-20, sy + 9 * s, W + 40, 4 * s);
    while (x < W + 60 * s) {
      const k = Math.floor(R() * 6), u = s * (0.85 + R() * 0.3); g.fillStyle = R() > 0.5 ? tone : tone2;
      g.save(); g.translate(x, sy); g.scale(u, u); g.beginPath();
      if (k === 0) { g.moveTo(-9, -84); g.lineTo(9, -84); g.lineTo(9, -56); g.lineTo(34, -6); g.quadraticCurveTo(35, 0, 28, 0); g.lineTo(-28, 0); g.quadraticCurveTo(-35, 0, -34, -6); g.lineTo(-9, -56); }
      else if (k === 1) { g.rect(-27, -66, 54, 66); }
      else if (k === 2) { g.rect(-8, -70, 16, 24); g.moveTo(30, -28); g.arc(0, -28, 30, 0, TAU); }
      else if (k === 3) { g.rect(-13, -78, 26, 14); g.moveTo(-22, -54); g.quadraticCurveTo(-22, -64, -10, -64); g.lineTo(10, -64); g.quadraticCurveTo(22, -64, 22, -54); g.lineTo(22, 0); g.lineTo(-22, 0); }
      else if (k === 4) { g.rect(-11, -96, 22, 96); g.rect(17, -80, 20, 80); }
      else { g.rect(-30, -40, 60, 40); g.rect(-24, -56, 48, 13); }
      g.closePath(); g.fill(); g.restore(); x += (96 + R() * 110) * s;
    }
    g.globalAlpha = 1;
    g.fillStyle = lin(g, 0, hy - 90 * s, 0, hy, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.35)']]); g.fillRect(0, hy - 90 * s, W, 90 * s);
    g.restore();
    /* bench */
    g.fillStyle = lin(g, 0, hy, 0, H, [[0, top[0]], [0.35, top[1]], [1, top[0]]]); g.fillRect(0, hy, W, H - hy);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(0, hy, W, 2);
    g.fillStyle = lin(g, 0, hy + 2, 0, hy + 26 * s, [[0, 'rgba(60,84,140,.16)'], [1, 'rgba(60,84,140,0)']]); g.fillRect(0, hy + 2, W, 26 * s);
    g.fillStyle = rad(g, W * 0.36, hy + (H - hy) * 0.45, 0, W * 0.5, [[0, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(0, hy, W, H - hy);
  };

  /* ---------- vessels ---------- */
  /* A vessel is a profile [t, r]: t is height from 0 (bottom) to 1 (rim), r is radius in world units. */
  function sampler(pts, smooth) {
    return (t) => {
      if (t <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) {
        const a = pts[i - 1], b = pts[i]; let u = (t - a[0]) / (b[0] - a[0] || 1); if (smooth) u = u * u * (3 - 2 * u); return lerp(a[1], b[1], u);
      }
      return pts[pts.length - 1][1];
    };
  }
  A.shapes = {
    beaker: { h: 150, k: 0.17, pts: [[0, 53], [0.04, 57], [0.94, 57], [1, 61]], smooth: true },
    smallBeaker: { h: 104, k: 0.17, pts: [[0, 38], [0.05, 41], [0.93, 41], [1, 44]], smooth: true },
    cup: { h: 112, k: 0.17, pts: [[0, 36], [0.04, 38], [0.95, 50], [1, 52]] },
    flask: { h: 176, k: 0.17, pts: [[0, 62], [0.05, 67], [0.58, 24], [0.64, 21], [0.95, 21], [1, 25]], smooth: false },
    tube: { h: 150, k: 0.2, pts: [[0, 3], [0.03, 10], [0.07, 14], [0.12, 16.5], [0.95, 17], [1, 20]] },
    vial: { h: 84, k: 0.18, pts: [[0, 22], [0.05, 24], [0.74, 24], [0.84, 16], [1, 16]], smooth: true },
    bottle: { h: 214, k: 0.15, pts: [[0, 40], [0.03, 46], [0.1, 48], [0.3, 46], [0.36, 48], [0.58, 48], [0.66, 46], [0.88, 17], [0.92, 15], [1, 15]], smooth: true },
    jar: { h: 128, k: 0.17, pts: [[0, 48], [0.05, 54], [0.8, 54], [0.9, 44], [1, 44]], smooth: true },
    cylinder: { h: 210, k: 0.2, pts: [[0, 21], [0.02, 22], [0.97, 22], [1, 25]] },
    tank: { h: 230, k: 0.12, pts: [[0, 146], [0.03, 150], [0.97, 150], [1, 153]] }
  };
  /* Geometry helper: v = {x, y, shape, s}. Use it to place things inside a vessel. */
  const geo = (A.geo = (v) => {
    const S = typeof v.shape === 'string' ? A.shapes[v.shape] : v.shape, s = v.s || 1, H = (v.h || S.h) * s, f = S._f || (S._f = sampler(S.pts, S.smooth));
    return { S, H, k: S.k, r: (t) => f(clamp(t, 0, 1)) * s, yAt: (t) => v.y - t * H, top: v.y - H, x: v.x, y: v.y, s, floor: (S.floor === undefined ? 0.035 : S.floor) };
  });
  /* Fraction of inner volume -> height fraction (0..1). Correct for any profile. */
  A.levelFor = (shape, frac) => {
    const S = typeof shape === 'string' ? A.shapes[shape] : shape, N = 160;
    if (!S._v) { const f = S._f || (S._f = sampler(S.pts, S.smooth)), a = [0]; for (let i = 1; i <= N; i++) { const r = f((i - 0.5) / N); a.push(a[i - 1] + r * r); } S._v = a; }
    const a = S._v, want = clamp(frac, 0, 1) * a[N]; let i = 1; while (i < N && a[i] < want) i++;
    return (i - 1 + (want - a[i - 1]) / (a[i] - a[i - 1] || 1)) / N;
  };
  function sidePath(g, q, t0, t1, inset, N) {
    N = N || 30; const L = [];
    for (let i = 0; i <= N; i++) { const t = lerp(t0, t1, i / N); L.push([Math.max(0.5, q.r(t) - inset), q.yAt(t)]); }
    const r0 = L[0][0], y0 = L[0][1];
    g.beginPath(); g.moveTo(q.x - r0, y0);
    for (let i = 1; i <= N; i++) g.lineTo(q.x - L[i][0], L[i][1]);
    for (let i = N; i >= 0; i--) g.lineTo(q.x + L[i][0], L[i][1]);
    ell(g, q.x, y0, r0, r0 * q.k, 0, Math.PI); g.closePath();
    return L;
  }
  A.vesselPath = (g, v, t0, t1, inset) => sidePath(g, geo(v), t0 || 0, t1 === undefined ? 1 : t1, inset || 0);
  /* Liquid colour is any css colour. alpha sets how clear it is: 0.45 water, 0.75 dye, 0.95 milky. */
  function liquid(g, q, L, wall) {
    if (!L || !(L.level > q.floor + 0.004)) { if (L && L.inside) { g.save(); sidePath(g, q, q.floor, 1, wall); g.clip(); L.inside(g, q, q.floor); g.restore(); } return; }
    const t1 = Math.min(L.level, 0.985), r = Math.max(1, q.r(t1) - wall), y = q.yAt(t1), col = L.color || A.C.water, a = L.alpha === undefined ? 0.5 : L.alpha, tl = L.tilt || 0;
    let rm = 0; for (let i = 0; i <= 10; i++) rm = Math.max(rm, q.r(lerp(q.floor, t1, i / 10)));
    g.save();
    sidePath(g, q, q.floor, t1, wall);
    g.fillStyle = lin(g, q.x - rm, 0, q.x + rm, 0, [[0, A.alpha(A.dark(col, 0.34), Math.min(1, a + 0.22))], [0.13, A.alpha(A.dark(col, 0.07), a)], [0.42, A.alpha(A.light(col, 0.16), a * 0.88)], [0.8, A.alpha(col, a)], [0.95, A.alpha(A.dark(col, 0.2), Math.min(1, a + 0.12))], [1, A.alpha(A.dark(col, 0.42), Math.min(1, a + 0.25))]]);
    g.fill();
    g.fillStyle = lin(g, 0, y, 0, q.y, [[0, 'rgba(255,255,255,.16)'], [0.35, 'rgba(255,255,255,0)'], [0.8, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.26)']]); g.fill();
    if (L.bottomColor) { g.fillStyle = lin(g, 0, y, 0, q.y, [[0, A.alpha(L.bottomColor, 0)], [0.35, A.alpha(L.bottomColor, 0)], [1, A.alpha(L.bottomColor, 0.9)]]); g.fill(); }
    g.save(); g.clip(); if (L.inside) L.inside(g, q, t1); g.restore();
    /* surface */
    g.translate(q.x, y); if (tl) g.transform(1, tl, 0, 1, 0, 0);
    g.beginPath(); ell(g, 0, 0, r, r * q.k);
    g.fillStyle = lin(g, -r, 0, r, 0, [[0, A.alpha(A.light(col, 0.5), Math.min(1, a + 0.24))], [0.55, A.alpha(A.light(col, 0.24), Math.min(1, a + 0.16))], [1, A.alpha(A.light(col, 0.42), Math.min(1, a + 0.24))]]); g.fill();
    g.strokeStyle = A.alpha(A.dark(col, 0.3), 0.4); g.lineWidth = 1; g.beginPath(); ell(g, 0, 0, r, r * q.k, Math.PI, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.6; g.beginPath(); ell(g, 0, 0, r - 0.6, r * q.k, 0.1, Math.PI - 0.1); g.stroke();
    if (L.top) L.top(g, r, r * q.k);
    g.restore();
  }
  /* A glass or clear-plastic vessel.
     v: { x, y, shape, s, liquid:{level,color,alpha,inside(g,q,t),top(g,rx,ry)}, tint, marks:[{t,label}], marksSide:'right'|'left', cap:'#color', behind(g,q), shadow:false } */
  A.vessel = (g, v) => {
    const q = geo(v), wall = v.wall === undefined ? 3 : v.wall, rt = q.r(1), rb = q.r(0.03);
    let rm = 0; for (let i = 0; i <= 20; i++) rm = Math.max(rm, q.r(i / 20));
    const Lq = v.liquid, tint = v.tint || '#BFD6F6';
    if (v.shadow !== false) A.shadow(g, v.x, v.y, Math.max(rb, rm * 0.86), { k: q.k * 1.35, tint: Lq && Lq.level > 0.06 && (Lq.alpha === undefined ? 0.5 : Lq.alpha) > 0.3 ? Lq.color || A.C.water : null });
    g.save();
    /* back wall */
    sidePath(g, q, 0, 1, 0, 40);
    g.fillStyle = lin(g, v.x - rm, 0, v.x + rm, 0, [[0, A.alpha(tint, 0.5)], [0.16, A.alpha(tint, 0.16)], [0.5, 'rgba(255,255,255,.13)'], [0.86, A.alpha(tint, 0.2)], [1, A.alpha(tint, 0.6)]]); g.fill();
    if (!v.cap) {
      g.beginPath(); ell(g, v.x, q.top, rt, rt * q.k); g.fillStyle = 'rgba(255,255,255,.2)'; g.fill();
      g.strokeStyle = A.alpha(A.C.glassEdge, 0.5); g.lineWidth = 1.6; g.beginPath(); ell(g, v.x, q.top, rt, rt * q.k, Math.PI, TAU); g.stroke();
    }
    if (v.behind) v.behind(g, q);
    liquid(g, q, Lq, wall);
    /* thick base catches light */
    g.beginPath(); ell(g, v.x, q.yAt(0.012), Math.max(1, rb - 4), (rb - 4) * q.k, 0.15, Math.PI - 0.15); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.stroke();
    /* outline: soft blue edge with a white inner line, so it reads on light and dark */
    sidePath(g, q, 0, 1, 0, 40); g.strokeStyle = A.alpha(A.C.glassEdge, 0.62); g.lineWidth = 1.7; g.lineJoin = 'round';
    g.save(); g.beginPath(); g.rect(v.x - rm - 6, q.top + (v.cap ? -2 : 0.8), rm * 2 + 12, q.H + rm); g.clip(); sidePath(g, q, 0, 1, 0, 40); g.stroke();
    sidePath(g, q, 0.02, 1, 2, 40); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.2; g.stroke(); g.restore();
    /* reflections follow the profile */
    streak(g, q, -0.76, 0.1, 0.9, Math.max(2.4, rm * 0.105), 0.72); streak(g, q, -0.56, 0.16, 0.62, Math.max(1, rm * 0.03), 0.5); streak(g, q, 0.84, 0.12, 0.86, Math.max(1.2, rm * 0.045), 0.42);
    if (v.marks) marks(g, q, v);
    if (v.front) v.front(g, q);
    if (!v.cap) {
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.6; g.beginPath(); ell(g, v.x, q.top, rt - 0.4, rt * q.k, 0, Math.PI); g.stroke();
      g.strokeStyle = A.alpha(A.C.glassEdge, 0.55); g.lineWidth = 1.2; g.beginPath(); ell(g, v.x, q.top + 1.7, rt, rt * q.k, 0.02, Math.PI - 0.02); g.stroke();
    } else {
      const c = v.cap, ch = 20 * q.s, cr = rt + 3; const cy = q.top + 3;
      g.fillStyle = lin(g, v.x - cr, 0, v.x + cr, 0, [[0, A.dark(c, 0.35)], [0.25, A.light(c, 0.3)], [0.5, c], [1, A.dark(c, 0.4)]]);
      g.beginPath(); g.moveTo(v.x - cr, cy - ch); g.lineTo(v.x - cr, cy); ell(g, v.x, cy, cr, cr * q.k, Math.PI, 0, true); g.lineTo(v.x + cr, cy - ch); g.closePath(); g.fill();
      g.strokeStyle = A.alpha(A.dark(c, 0.5), 0.35); g.lineWidth = 1; for (let i = -4; i <= 4; i++) { const xx = v.x + cr * Math.sin((i / 5) * 1.45); g.beginPath(); g.moveTo(xx, cy - ch + 4); g.lineTo(xx, cy + cr * q.k * Math.cos((i / 5) * 1.45) - 2); g.stroke(); }
      g.beginPath(); ell(g, v.x, cy - ch, cr, cr * q.k); g.fillStyle = A.light(c, 0.22); g.fill();
    }
    g.restore();
    return q;
  };
  function streak(g, q, u, t0, t1, w, a) {
    const N = 16; g.beginPath();
    for (let i = 0; i <= N; i++) { const t = lerp(t0, t1, i / N), x = q.x + q.r(t) * u, y = q.yAt(t) + q.r(t) * q.k * Math.sqrt(1 - u * u) * 0.6; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = lin(g, 0, q.yAt(t1), 0, q.yAt(t0), [[0, `rgba(255,255,255,${a})`], [0.7, `rgba(255,255,255,${a * 0.55})`], [1, 'rgba(255,255,255,.05)']]); g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
  }
  function marks(g, q, v) {
    const side = v.marksSide === 'left' ? -1 : 1;
    v.marks.forEach((m) => {
      const r = q.r(m.t), y = q.yAt(m.t), a0 = side > 0 ? 0.42 : Math.PI - 0.42, a1 = side > 0 ? 0.42 + (m.label ? 0.52 : 0.3) : Math.PI - 0.42 - (m.label ? 0.52 : 0.3);
      g.strokeStyle = 'rgba(16,34,63,.6)'; g.lineWidth = m.label ? 1.6 : 1.1; g.beginPath(); ell(g, q.x, y, r - 1, (r - 1) * q.k, Math.min(a0, a1), Math.max(a0, a1)); g.stroke();
      if (m.label) A.text(g, m.label, q.x + side * r * Math.cos(0.95) - side * 5, y + r * q.k * Math.sin(0.95) + 0.5, { fixed: true, size: v.markSize || 12, align: side > 0 ? 'right' : 'left', color: 'rgba(16,34,63,.82)', weight: 500 });
    });
  }

  /* ---------- solids in and on things ---------- */
  /* Powder heap. (x,y) is the centre of its base; w and h its size. */
  A.powder = (g, x, y, w, h, color, seed) => {
    if (w < 1 || h < 0.4) return; color = color || '#FFFFFF'; const R = A.rng(seed || 3);
    g.save(); g.beginPath(); g.moveTo(x - w / 2, y);
    const N = 14; for (let i = 0; i <= N; i++) { const u = i / N, e = Math.sin(Math.PI * u); g.lineTo(x - w / 2 + w * u, y - h * Math.pow(e, 0.8) * (0.93 + R() * 0.14)); }
    ell(g, x, y, w / 2, w * 0.07, 0, Math.PI); g.closePath();
    g.fillStyle = lin(g, x - w / 2, y - h, x + w / 2, y, [[0, A.light(color, 0.55)], [0.5, color], [1, A.dark(color, 0.2)]]); g.fill();
    g.strokeStyle = A.alpha(A.dark(color, 0.45), 0.28); g.lineWidth = 0.9; g.stroke(); g.clip();
    const n = Math.min(70, 8 + (w * h) / 26);
    for (let i = 0; i < n; i++) { g.fillStyle = R() > 0.5 ? A.alpha(A.dark(color, 0.4), 0.2) : 'rgba(255,255,255,.85)'; g.fillRect(x - w / 2 + R() * w, y - R() * h, 1.6, 1.6); }
    g.restore();
  };
  A.weighBoat = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, w = 46 * s, h = 17 * s;
    if (o.shadow !== false) A.shadow(g, x, y, w * 0.8, { a: 0.24 });
    g.fillStyle = lin(g, x - w, 0, x + w, 0, [[0, '#D5DCEA'], [0.4, '#FFFFFF'], [1, '#C5CEE0']]);
    g.beginPath(); ell(g, x, y - h, w, w * 0.2); g.fill();
    g.fillStyle = 'rgba(90,110,160,.16)'; g.beginPath(); ell(g, x, y - h + 2, w * 0.86, w * 0.15); g.fill();
    if (o.mass > 0) { const p = Math.pow(o.mass, 0.36); A.powder(g, x, y - h + 6 * s, Math.min(w * 1.45, 46 * s * p), 15 * s * p, o.color, o.seed); }
    g.beginPath(); g.moveTo(x - w, y - h); g.bezierCurveTo(x - w * 0.9, y - 2, x - w * 0.6, y + 2, x - w * 0.5, y + 1); g.lineTo(x + w * 0.5, y + 1); g.bezierCurveTo(x + w * 0.6, y + 2, x + w * 0.9, y - 2, x + w, y - h); ell(g, x, y - h, w, w * 0.2, 0, Math.PI); g.closePath();
    g.fillStyle = lin(g, x - w, 0, x + w, 0, [[0, '#E3E8F3'], [0.32, '#FFFFFF'], [0.7, '#E6EBF5'], [1, '#BFC9DD']]); g.fill();
    g.strokeStyle = 'rgba(74,108,168,.45)'; g.lineWidth = 1; g.stroke();
  };
  A.ice = (g, x, y, s, rot) => {
    g.save(); g.translate(x, y); g.rotate(rot || 0); const w = 13 * s;
    rr(g, -w, -w, w * 2, w * 2, 4 * s); g.fillStyle = lin(g, -w, -w, w, w, [[0, 'rgba(255,255,255,.95)'], [0.5, 'rgba(205,230,255,.6)'], [1, 'rgba(150,195,245,.7)']]); g.fill();
    g.strokeStyle = 'rgba(110,155,220,.7)'; g.lineWidth = 1.2; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.6 * s; g.beginPath(); g.moveTo(-w * 0.55, w * 0.35); g.lineTo(-w * 0.55, -w * 0.55); g.lineTo(w * 0.3, -w * 0.55); g.stroke(); g.restore();
  };

  /* ---------- fire ---------- */
  /* Flame with its base at (x, y). size ~1 is a tea light. */
  A.flame = (g, x, y, size, t, wind) => {
    if (size < 0.03) return; const f = Math.sin(t * 9.1) * 0.05 + Math.sin(t * 14.7 + 1) * 0.035, h = 50 * size * (1 + f), w = 11.5 * size * (1 - f * 0.5), lean = (Math.sin(t * 5.3) * 2 + (wind || 0) * 16) * size;
    g.save(); g.globalCompositeOperation = 'source-over';
    g.fillStyle = rad(g, x + lean * 0.4, y - h * 0.5, 0, h * 1.9, [[0, 'rgba(255,196,84,.42)'], [0.45, 'rgba(255,190,90,.14)'], [1, 'rgba(255,190,90,0)']]); g.beginPath(); g.arc(x, y - h * 0.5, h * 1.9, 0, TAU); g.fill();
    const body = (hh, ww, off) => { g.beginPath(); g.moveTo(x, y + 1); g.bezierCurveTo(x - ww * 1.35, y - hh * 0.12, x - ww * 0.85 + lean * 0.4, y - hh * 0.55, x + lean, y - hh - off); g.bezierCurveTo(x + ww * 0.85 + lean * 0.4, y - hh * 0.55, x + ww * 1.35, y - hh * 0.12, x, y + 1); g.closePath(); };
    body(h, w, 0); g.fillStyle = lin(g, 0, y, 0, y - h, [[0, 'rgba(74,120,255,.75)'], [0.16, 'rgba(255,150,40,.85)'], [0.5, 'rgba(255,190,60,.97)'], [0.85, 'rgba(255,160,40,.85)'], [1, 'rgba(255,130,30,.25)']]); g.fill();
    body(h * 0.7, w * 0.62, 0); g.fillStyle = lin(g, 0, y, 0, y - h * 0.7, [[0, 'rgba(120,160,255,.35)'], [0.3, 'rgba(255,240,180,.95)'], [1, 'rgba(255,248,214,.75)']]); g.fill();
    g.restore();
  };
  A.teaLight = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, w = 31 * s, h = 25 * s, k = 0.24, wax = o.wax === undefined ? 1 : o.wax;
    if (o.shadow !== false) A.shadow(g, x, y, w * 1.05);
    const wy = y - h * (0.34 + 0.5 * wax), dy = y - h;
    g.fillStyle = '#98A2B5'; g.beginPath(); ell(g, x, dy, w, w * k); g.fill();
    g.save(); g.beginPath(); ell(g, x, dy, w - 1.5, (w - 1.5) * k); g.clip();
    g.fillStyle = lin(g, x - w, 0, x + w, 0, [[0, '#7F8AA0'], [0.4, '#C6CEDB'], [1, '#8C97AC']]); g.fillRect(x - w, dy - w, w * 2, w * 2);
    g.beginPath(); ell(g, x, wy, w - 3, (w - 3) * k); g.fillStyle = lin(g, x - w, wy, x + w, wy, [[0, '#FFFDF6'], [1, '#E9E2D2']]); g.fill();
    if (o.lit > 0.05) { g.beginPath(); ell(g, x, wy, w * 0.72 * o.lit, w * 0.72 * k * o.lit); g.fillStyle = 'rgba(255,214,130,.6)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.stroke(); }
    g.restore();
    g.strokeStyle = '#2B2622'; g.lineWidth = 2.2 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, wy - 1); g.quadraticCurveTo(x + 1, wy - 8 * s, x + 2 * s, wy - 13 * s); g.stroke();
    g.beginPath(); g.moveTo(x - w, dy); g.lineTo(x - w * 0.97, y); ell(g, x, y, w * 0.97, w * 0.97 * k, Math.PI, 0, true); g.lineTo(x + w, dy); ell(g, x, dy, w, w * k, 0, Math.PI); g.closePath(); g.fillStyle = A.metal(g, x - w, x + w, '#BCC5D3'); g.fill();
    g.strokeStyle = 'rgba(60,76,110,.18)'; g.lineWidth = 1; for (let i = -7; i <= 7; i++) { const xx = x + w * Math.sin((i / 8) * 1.5); g.beginPath(); g.moveTo(xx, dy + w * k * Math.cos((i / 8) * 1.5) + 1); g.lineTo(xx * 0.97 + x * 0.03, y + w * k * Math.cos((i / 8) * 1.5) - 1); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.6; g.beginPath(); ell(g, x, dy, w, w * k, 0, Math.PI); g.stroke();
    if (o.lit > 0.03) A.flame(g, x + 2 * s, wy - 9 * s, s * o.lit * (o.flame || 1), o.t || 0, o.wind);
    return { wickX: x + 2 * s, wickY: wy - 13 * s };
  };

  /* ---------- instruments ---------- */
  A.lcd = (g, x, y, w, h, str, unit, o) => {
    o = o || {}; rr(g, x, y, w, h, 4); g.fillStyle = lin(g, 0, y, 0, y + h, [[0, '#C3D3C6'], [1, '#DDE8DA']]); g.fill();
    g.strokeStyle = 'rgba(16,34,63,.55)'; g.lineWidth = 1.2; g.stroke();
    g.save(); g.font = A.font(o.size || h * 0.68, 600); g.textBaseline = 'middle'; g.fillStyle = o.off ? 'rgba(16,34,63,.18)' : '#10223F';
    const uw = unit ? g.measureText(' ' + unit).width * 0.62 : 0, cw = g.measureText('0').width; const tot = [...str].reduce((a, c) => a + (c === '.' ? cw * 0.45 : cw), 0); let px = unit ? x + w - 6 - uw : x + w / 2 + tot / 2; g.textAlign = 'center';
    for (let i = str.length - 1; i >= 0; i--) { const c = str[i], ww = c === '.' ? cw * 0.45 : cw; g.fillText(c, px - ww / 2, y + h / 2 + 1); px -= ww; }
    if (unit) { g.font = A.font((o.size || h * 0.68) * 0.62, 600); g.textAlign = 'right'; g.fillText(unit, x + w - 5, y + h * 0.6); } g.restore();
  };
  /* Digital balance. Things stand on it at panY(). */
  A.balance = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, w = 84 * s, h = 34 * s;
    A.shadow(g, x, y, w * 1.02, { k: 0.17 });
    const top = y - h; g.fillStyle = lin(g, 0, top - 14 * s, 0, top + 8 * s, [[0, '#E9EEF8'], [1, '#FFFFFF']]);
    g.beginPath(); g.moveTo(x - w * 0.86, top - 15 * s); g.lineTo(x + w * 0.86, top - 15 * s); g.quadraticCurveTo(x + w * 0.93, top - 15 * s, x + w * 0.95, top - 9 * s); g.lineTo(x + w, top + 6 * s); g.lineTo(x - w, top + 6 * s); g.lineTo(x - w * 0.95, top - 9 * s); g.quadraticCurveTo(x - w * 0.93, top - 15 * s, x - w * 0.86, top - 15 * s); g.closePath(); g.fill();
    rr(g, x - w, top + 3 * s, w * 2, h - 1 * s, 7 * s); g.fillStyle = lin(g, 0, top, 0, y, [[0, '#FFFFFF'], [0.2, '#EEF2FA'], [1, '#C3CDE2']]); g.fill(); g.strokeStyle = 'rgba(74,108,168,.35)'; g.lineWidth = 1; g.stroke();
    /* pan */
    const py = top - 11 * s; g.fillStyle = '#8E9AB2'; g.beginPath(); ell(g, x, py + 4 * s, w * 0.74, w * 0.12); g.fill();
    g.fillStyle = lin(g, x - w * 0.75, 0, x + w * 0.75, 0, [[0, '#AEB8CA'], [0.3, '#FFFFFF'], [0.55, '#D3DAE6'], [0.8, '#F4F6FA'], [1, '#A7B2C6']]); g.beginPath(); ell(g, x, py, w * 0.75, w * 0.122); g.fill(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2; g.stroke();
    A.lcd(g, x - 40 * s, top + 9 * s, 80 * s, 19 * s, o.value === undefined || o.value === null ? '0.00' : typeof o.value === 'number' ? o.value.toFixed(o.dp === undefined ? 2 : o.dp) : o.value, 'g', { size: 16 * s });
    g.fillStyle = A.C.blue; g.beginPath(); g.arc(x + w * 0.76, top + 18 * s, 4 * s, 0, TAU); g.fill();
    return { panX: x, panY: py + 3 * s };
  };
  /* Digital stick thermometer. (x, y) is the probe tip. rot in radians, 0 is vertical. */
  A.thermometer = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, L = (o.len || 150) * s;
    g.save(); g.translate(x, y); g.rotate(o.rot || 0);
    g.fillStyle = A.metal(g, -2.6 * s, 2.6 * s, '#C2CAD8'); g.beginPath(); g.moveTo(-2.6 * s, -L); g.lineTo(-2.6 * s, -5 * s); g.lineTo(0, 0); g.lineTo(2.6 * s, -5 * s); g.lineTo(2.6 * s, -L); g.closePath(); g.fill(); g.strokeStyle = 'rgba(40,58,98,.5)'; g.lineWidth = 0.8; g.stroke();
    const hw = 25 * s, hh = 58 * s, c = o.color || A.C.blue; const ty = -L - hh;
    rr(g, -hw, ty, hw * 2, hh, 13 * s); g.fillStyle = lin(g, -hw, 0, hw, 0, [[0, A.light(c, 0.28)], [0.3, A.light(c, 0.1)], [1, A.dark(c, 0.28)]]); g.fill();
    g.fillStyle = A.dark(c, 0.3); g.beginPath(); g.moveTo(-8 * s, -L - 1); g.lineTo(8 * s, -L - 1); g.lineTo(5 * s, -L + 9 * s); g.lineTo(-5 * s, -L + 9 * s); g.closePath(); g.fill();
    g.save(); g.translate(0, ty + hh * 0.42); g.rotate(-(o.rot || 0) * (o.upright ? 1 : 0)); A.lcd(g, -21 * s, -12 * s, 42 * s, 23 * s, o.value === undefined ? '--' : typeof o.value === 'number' ? o.value.toFixed(o.dp === undefined ? 1 : o.dp) : o.value, '', { size: 14.5 * s }); g.restore();
    A.text(g, '°C', 0, ty + hh * 0.8, { fixed: true, size: 12 * s, color: '#fff', weight: 600 });
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(-hw + 5 * s, ty + 15 * s); g.lineTo(-hw + 5 * s, ty + hh - 15 * s); g.stroke();
    g.restore();
  };
  /* Dropper / graduated pipette. (x, y) is the tip. fill 0..1 of the stem, squeeze 0..1. */
  A.dropper = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, L = (o.len || 92) * s, w = 6 * s, sq = o.squeeze || 0, col = o.color || A.C.water;
    g.save(); g.translate(x, y); g.rotate(o.rot || 0);
    const path = () => { g.beginPath(); g.moveTo(-1.6 * s, 0); g.lineTo(-2.4 * s, -20 * s); g.quadraticCurveTo(-w, -27 * s, -w, -34 * s); g.lineTo(-w, -L); g.lineTo(w, -L); g.lineTo(w, -34 * s); g.quadraticCurveTo(w, -27 * s, 2.4 * s, -20 * s); g.lineTo(1.6 * s, 0); g.closePath(); };
    path(); g.fillStyle = 'rgba(225,236,252,.5)'; g.fill();
    if (o.fill > 0) { g.save(); path(); g.clip(); g.fillStyle = lin(g, -w, 0, w, 0, [[0, A.alpha(A.dark(col, 0.2), 0.9)], [0.4, A.alpha(A.light(col, 0.2), 0.85)], [1, A.alpha(A.dark(col, 0.25), 0.9)]]); g.fillRect(-w, -L * clamp(o.fill, 0, 1), w * 2, L); g.restore(); }
    path(); g.strokeStyle = A.alpha(A.C.glassEdge, 0.75); g.lineWidth = 1.3; g.stroke();
    if (o.marks !== false) { g.strokeStyle = 'rgba(16,34,63,.55)'; g.lineWidth = 1; for (let i = 0; i < 5; i++) { const yy = -40 * s - (i * (L - 50 * s)) / 5; g.beginPath(); g.moveTo(w, yy); g.lineTo(w - (i % 2 ? 4 : 6) * s, yy); g.stroke(); } }
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.6 * s; g.beginPath(); g.moveTo(-w + 2.4 * s, -36 * s); g.lineTo(-w + 2.4 * s, -L + 4); g.stroke();
    const bw = 13.5 * s * (1 - 0.3 * sq), bh = 46 * s, bc = o.bulb || '#3A6ABC';
    rr(g, -9 * s, -L - 6 * s, 18 * s, 9 * s, 3 * s); g.fillStyle = A.dark(bc, 0.15); g.fill();
    g.beginPath(); g.moveTo(-7.5 * s, -L - 5 * s); g.bezierCurveTo(-bw * 1.25, -L - 16 * s, -bw * 1.2, -L - bh, 0, -L - bh); g.bezierCurveTo(bw * 1.2, -L - bh, bw * 1.25, -L - 16 * s, 7.5 * s, -L - 5 * s); g.closePath();
    g.fillStyle = lin(g, -bw, 0, bw, 0, [[0, A.dark(bc, 0.12)], [0.3, A.light(bc, 0.42)], [0.55, bc], [1, A.dark(bc, 0.36)]]); g.fill();
    g.restore();
  };
  /* Syringe. (x, y) is the nozzle tip, pointing down when rot is 0. frac is plunger position 0..1. */
  A.syringe = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, L = (o.len || 190) * s, w = (o.w || 24) * s, max = o.max || 60, f = clamp(o.frac || 0, 0, 1), col = o.color;
    const y0 = -20 * s, yp = y0 - f * L; /* barrel floor and plunger face */
    g.save(); g.translate(x, y); g.rotate(o.rot || 0);
    /* rod and thumb plate */
    g.fillStyle = lin(g, -w * 0.4, 0, w * 0.4, 0, [[0, '#C9D3E6'], [0.35, '#FFFFFF'], [1, '#AFBBD3']]); g.fillRect(-w * 0.34, yp - L - 22 * s, w * 0.68, L + 14 * s); g.strokeStyle = 'rgba(74,108,168,.4)'; g.lineWidth = 1; g.strokeRect(-w * 0.34, yp - L - 22 * s, w * 0.68, L + 14 * s);
    rr(g, -w * 1.1, yp - L - 32 * s, w * 2.2, 11 * s, 5 * s); g.fillStyle = lin(g, 0, yp - L - 32 * s, 0, yp - L - 20 * s, [[0, '#FFFFFF'], [1, '#B9C5DC']]); g.fill(); g.stroke();
    const barrel = () => { g.beginPath(); g.moveTo(-3.4 * s, 0); g.lineTo(-3.8 * s, -13 * s); g.quadraticCurveTo(-w, -14 * s, -w, y0 - 5 * s); g.lineTo(-w, y0 - L - 12 * s); g.lineTo(w, y0 - L - 12 * s); g.lineTo(w, y0 - 5 * s); g.quadraticCurveTo(w, -14 * s, 3.8 * s, -13 * s); g.lineTo(3.4 * s, 0); g.closePath(); };
    barrel(); g.fillStyle = lin(g, -w, 0, w, 0, [[0, 'rgba(180,205,242,.55)'], [0.3, 'rgba(255,255,255,.25)'], [0.8, 'rgba(210,226,250,.25)'], [1, 'rgba(160,190,236,.6)']]); g.fill();
    g.save(); barrel(); g.clip();
    if (col && (o.liquid === undefined ? 1 : o.liquid) > 0) { const lf = o.liquid === undefined ? f : Math.min(o.liquid, f), ly = y0 - lf * L; g.fillStyle = lin(g, -w, 0, w, 0, [[0, A.alpha(A.dark(col, 0.25), o.alpha || 0.8)], [0.4, A.alpha(A.light(col, 0.2), (o.alpha || 0.8) * 0.9)], [1, A.alpha(A.dark(col, 0.3), o.alpha || 0.8)]]); g.fillRect(-w, ly, w * 2, 40 * s - ly); g.fillStyle = 'rgba(255,255,255,.6)'; if (lf < f - 0.01) g.fillRect(-w, ly, w * 2, 1.6); }
    if (o.inside) o.inside(g, { w, y0, yp, L });
    g.fillStyle = lin(g, -w, 0, w, 0, [[0, '#1B2536'], [0.35, '#55627A'], [1, '#141C2B']]); g.beginPath(); g.moveTo(-w + 1, yp - 13 * s); g.lineTo(-w + 1, yp - 2 * s); g.quadraticCurveTo(0, yp + 3 * s, w - 1, yp - 2 * s); g.lineTo(w - 1, yp - 13 * s); g.closePath(); g.fill(); g.restore();
    barrel(); g.strokeStyle = A.alpha(A.C.glassEdge, 0.75); g.lineWidth = 1.5; g.stroke();
    const step = o.step || max / 12, big = o.label || max / 6; for (let v = 0; v <= max + 1e-6; v += step) { const yy = y0 - (v / max) * L, isB = Math.abs(v / big - Math.round(v / big)) < 1e-6; g.strokeStyle = 'rgba(16,34,63,.7)'; g.lineWidth = isB ? 1.5 : 1; g.beginPath(); g.moveTo(w - 1, yy); g.lineTo(w - (isB ? 11 : 6.5) * s, yy); g.stroke(); if (isB && v > 0) { g.save(); g.translate(w - 13 * s, yy); if (o.uprightText) g.rotate(-(o.rot || 0)); A.text(g, String(Math.round(v * 10) / 10), 0, 0, { fixed: true, size: 12 * s, align: o.uprightText ? 'center' : 'right', weight: 600 }); g.restore(); } }
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(-w + 6 * s, y0 - 10 * s); g.lineTo(-w + 6 * s, y0 - L); g.stroke();
    rr(g, -w * 1.55, y0 - L - 17 * s, w * 3.1, 8 * s, 4 * s); g.fillStyle = lin(g, 0, y0 - L - 17 * s, 0, y0 - L - 8 * s, [[0, '#fff'], [1, '#B6C5E2']]); g.fill(); g.strokeStyle = 'rgba(74,108,168,.5)'; g.lineWidth = 1; g.stroke();
    if (o.cap) { rr(g, -7 * s, -8 * s, 14 * s, 16 * s, 3 * s); g.fillStyle = lin(g, -7 * s, 0, 7 * s, 0, [[0, A.light(o.cap, 0.3)], [1, A.dark(o.cap, 0.25)]]); g.fill(); }
    g.restore();
    return { plate: { x: x + Math.sin(o.rot || 0) * -(yp - L - 27 * s) , y: y + Math.cos(o.rot || 0) * (yp - L - 27 * s) } };
  };

  /* ---------- containers that are not glass ---------- */
  /* Foil cup, cut to show the water line */
  A.foilCup = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, H = 78 * s, rb = 44 * s, rt = 56 * s, k = 0.19, lv = o.level === undefined ? 0.6 : o.level; if (o.shadow) A.shadow(g, x, y, rb);
    const top = y - H; g.fillStyle = lin(g, x - rt, 0, x + rt, 0, [[0, '#7E8AA1'], [0.5, '#C9D1DD'], [1, '#EEF1F6']]); g.beginPath(); ell(g, x, top, rt, rt * k); g.fill();
    g.save(); g.beginPath(); ell(g, x, top, rt - 2, (rt - 2) * k); g.clip();
    if (lv > 0) { const wy = top + (1 - lv) * 15 * s, rw = rt - 4 * s; g.beginPath(); ell(g, x, wy, rw, rw * k); g.fillStyle = lin(g, x - rw, 0, x + rw, 0, [[0, '#BFE0FA'], [0.5, '#93C4EF'], [1, '#D6ECFC']]); g.fill(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.4; g.stroke(); if (o.top) { g.translate(x, wy); o.top(g, rw, rw * k); } }
    g.restore();
    const body = () => { g.beginPath(); g.moveTo(x - rt, top); g.lineTo(x - rb, y - 4); g.quadraticCurveTo(x - rb, y, x - rb + 4, y + 2); ell(g, x, y, rb - 3, rb * k * 0.9, Math.PI * 0.98, 0.02, true); g.quadraticCurveTo(x + rb, y, x + rb, y - 4); g.lineTo(x + rt, top); ell(g, x, top, rt, rt * k, 0, Math.PI); g.closePath(); };
    body(); g.fillStyle = A.metal(g, x - rt, x + rt, '#BEC7D5'); g.fill();
    g.save(); body(); g.clip(); const R = A.rng(11);
    for (let i = 0; i < 26; i++) { const u = -1 + (2 * (i + R())) / 26, xa = x + rt * Math.sin(u * 1.5), xb = x + rb * Math.sin(u * 1.5) + (R() - 0.5) * 5; g.strokeStyle = i % 2 ? `rgba(255,255,255,${0.3 + R() * 0.45})` : `rgba(50,68,106,${0.1 + R() * 0.16})`; g.lineWidth = 0.8 + R() * 2; g.beginPath(); g.moveTo(xa, top + rt * k * Math.cos(u * 1.5)); g.lineTo((xa + xb) / 2 + (R() - 0.5) * 7, top + H * (0.3 + R() * 0.4)); g.lineTo(xb, y + 8); g.stroke(); }
    if (o.glow) { g.fillStyle = rad(g, x, y + 6, 0, rb * 1.3, [[0, `rgba(255,170,60,${0.6 * o.glow})`], [1, 'rgba(255,170,60,0)']]); g.fillRect(x - rt, y - H, rt * 2, H * 1.3); if (o.soot) { g.fillStyle = rad(g, x, y + 4, 0, rb, [[0, `rgba(30,30,36,${0.5 * o.soot})`], [1, 'rgba(30,30,36,0)']]); g.fillRect(x - rt, y - H, rt * 2, H * 1.3); } }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.6 * s; g.beginPath(); ell(g, x, top, rt, rt * k, 0, Math.PI); g.stroke(); g.strokeStyle = 'rgba(80,98,136,.6)'; g.lineWidth = 1.1; g.beginPath(); ell(g, x, top + 1.8, rt, rt * k, 0, Math.PI); g.stroke();
    return { top, rt, k };
  };
  /* Insulated cup shown with a cut-away window so the liquid is visible */
  A.foamCup = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1; const sh = { h: 118, k: 0.17, floor: 0.06, pts: [[0, 40], [0.03, 42], [1, 56]] };
    const q = geo({ x, y, shape: sh, s }); A.shadow(g, x, y, 42 * s);
    g.fillStyle = '#DCE2EE'; g.beginPath(); ell(g, x, q.top, q.r(1), q.r(1) * q.k); g.fill();
    sidePath(g, q, 0, 1, 0); g.fillStyle = lin(g, x - 56 * s, 0, x + 56 * s, 0, [[0, '#D3DBEA'], [0.25, '#FFFFFF'], [0.65, '#F3F6FB'], [1, '#C2CCDF']]); g.fill(); g.strokeStyle = 'rgba(74,108,168,.35)'; g.lineWidth = 1; g.stroke();
    /* window */
    const W = { h: 118, k: 0.17, floor: 0.09, pts: [[0, 32], [0.03, 33], [1, 47]] }, qi = geo({ x, y, shape: W, s });
    g.save(); sidePath(g, qi, 0.08, 1, 0); g.fillStyle = 'rgba(198,212,238,.85)'; g.fill(); g.clip(); g.restore();
    if (o.liquid) liquid(g, qi, o.liquid, 0);
    g.strokeStyle = '#fff'; g.lineWidth = 5 * s; g.beginPath(); ell(g, x, q.top, q.r(1) - 2, q.r(1) * q.k); g.stroke(); g.strokeStyle = 'rgba(74,108,168,.35)'; g.lineWidth = 1; g.beginPath(); ell(g, x, q.top, q.r(1), q.r(1) * q.k); g.stroke();
    if (o.lid) { g.beginPath(); ell(g, x, q.top - 3 * s, q.r(1) + 3, (q.r(1) + 3) * q.k); g.fillStyle = lin(g, x - 60 * s, 0, x + 60 * s, 0, [[0, '#E9EEF8'], [0.4, '#fff'], [1, '#CBD5E8']]); g.fill(); g.stroke(); }
    return qi;
  };
  /* Zip bag. inflate 0..1 */
  A.zipBag = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, p = clamp(o.inflate || 0, 0, 1.15), w = 82 * s * (1 - 0.1 * p), h = 128 * s * (1 - 0.06 * p), b = 26 * s * p; A.shadow(g, x, y, w * (0.72 + 0.2 * p), { k: 0.16 + 0.05 * p });
    const path = () => { g.beginPath(); g.moveTo(x - w * 0.9, y - h); g.bezierCurveTo(x - w - b, y - h * 0.72, x - w - b, y - h * 0.16, x - w * 0.82, y); g.quadraticCurveTo(x, y + 9 * s + b * 0.2, x + w * 0.82, y); g.bezierCurveTo(x + w + b, y - h * 0.16, x + w + b, y - h * 0.72, x + w * 0.9, y - h); g.closePath(); };
    path(); g.fillStyle = lin(g, x - w, y - h, x + w, y, [[0, 'rgba(255,255,255,.55)'], [0.5, 'rgba(205,222,248,.32)'], [1, 'rgba(170,196,238,.5)']]); g.fill();
    g.save(); path(); g.clip(); if (o.inside) o.inside(g, { x, y, w, h });
    g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 7 * s; g.beginPath(); g.moveTo(x - w * 0.72 - b * 0.4, y - h * 0.72); g.quadraticCurveTo(x - w * 0.86 - b * 0.7, y - h * 0.45, x - w * 0.7 - b * 0.3, y - h * 0.2); g.stroke();
    g.strokeStyle = `rgba(90,120,180,${0.3 * (1 - p)})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - w * 0.3, y - h * 0.86); g.lineTo(x - w * 0.05, y - h * 0.3); g.moveTo(x + w * 0.4, y - h * 0.8); g.lineTo(x + w * 0.22, y - h * 0.25); g.stroke(); g.restore();
    path(); g.strokeStyle = A.alpha(A.C.glassEdge, 0.65); g.lineWidth = 1.6; g.stroke();
    rr(g, x - w * 0.92, y - h - 11 * s, w * 1.84, 13 * s, 3 * s); g.fillStyle = '#DDE8FB'; g.fill(); g.strokeStyle = A.alpha(A.C.glassEdge, 0.6); g.lineWidth = 1.1; g.stroke(); g.fillStyle = A.C.blue; rr(g, x - w * 0.9, y - h - 7 * s, w * 1.8, 3.6 * s, 1.6 * s); g.fill();
  };
  /* Dropper bottle or reagent bottle with a printed label */
  A.reagent = (g, x, y, o) => {
    o = o || {}; const s = o.s || 1, col = o.color || A.C.water;
    A.vessel(g, { x, y, s, shape: o.shape || 'vial', wall: 2.5, cap: o.open ? null : o.cap || A.C.curium, liquid: { level: o.level === undefined ? 0.66 : o.level, color: col, alpha: o.alpha === undefined ? 0.6 : o.alpha } });
    if (o.label) { const q = geo({ x, y, s, shape: o.shape || 'vial' }), r = q.r(0.4), y0 = q.yAt(0.56), y1 = q.yAt(0.17); g.beginPath(); g.moveTo(x - r, y0); ell(g, x, y0, r, r * q.k, Math.PI, 0, true); g.lineTo(x + r, y1); ell(g, x, y1, r, r * q.k, 0, Math.PI); g.closePath(); g.fillStyle = lin(g, x - r, 0, x + r, 0, [[0, '#DDE3EF'], [0.3, '#FFFFFF'], [1, '#D3DBEA']]); g.fill(); A.text(g, o.label, x, (y0 + y1) / 2 + r * q.k, { fixed: true, size: (o.labelSize || 13) * s, weight: 600 }); }
  };

  /* ---------- small effects ---------- */
  A.drop = (g, x, y, r, color) => { g.save(); g.translate(x, y); g.beginPath(); g.moveTo(0, -r * 1.9); g.bezierCurveTo(r * 0.35, -r * 0.9, r, -r * 0.4, r, r * 0.12); g.arc(0, r * 0.12, r, 0, Math.PI); g.bezierCurveTo(-r, -r * 0.4, -r * 0.35, -r * 0.9, 0, -r * 1.9); g.fillStyle = A.alpha(color, 0.92); g.fill(); g.strokeStyle = A.alpha(A.dark(color, 0.35), 0.5); g.lineWidth = 0.8; g.stroke(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); ell(g, -r * 0.35, -r * 0.05, r * 0.22, r * 0.34); g.fill(); g.restore(); };
  A.bubble = (g, x, y, r, a) => { a = a === undefined ? 1 : a; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = `rgba(255,255,255,${0.26 * a})`; g.fill(); g.strokeStyle = `rgba(255,255,255,${0.95 * a})`; g.lineWidth = Math.max(0.8, r * 0.2); g.stroke(); if (r > 1.8) { g.strokeStyle = `rgba(50,80,140,${0.28 * a})`; g.lineWidth = 0.7; g.beginPath(); g.arc(x, y, r + 0.5, 0.2, 2.2); g.stroke(); g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.arc(x - r * 0.36, y - r * 0.38, r * 0.24, 0, TAU); g.fill(); } };
  A.spark = (g, x, y, r, color, rot) => { g.save(); g.translate(x, y); g.rotate(rot || 0); g.beginPath(); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; i ? 0 : g.moveTo(0, -r); const b = a + Math.PI / 2; g.quadraticCurveTo(Math.sin(a + Math.PI / 4) * r * 0.14, -Math.cos(a + Math.PI / 4) * r * 0.14, Math.sin(b) * r, -Math.cos(b) * r); } g.closePath(); g.fillStyle = color || A.C.spark; g.fill(); g.restore(); };
  /* Pouring stream from (x0,y0) to (x1,y1), k = 0..1 strength */
  A.stream = (g, x0, y0, x1, y1, w, color, t) => { g.save(); g.lineCap = 'round'; const mx = x1, my = lerp(y0, y1, 0.25); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, x1, y1); g.strokeStyle = A.alpha(color, 0.8); g.lineWidth = w; g.stroke(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = w * 0.25; g.setLineDash([16, 12]); g.lineDashOffset = -(t || 0) * 240; g.beginPath(); g.moveTo(x0 - w * 0.18, y0); g.quadraticCurveTo(mx - w * 0.18, my, x1 - w * 0.18, y1); g.stroke(); g.restore(); };
  /* pH or test strip. pads: [{color,label}] from the wet end up. (x, y) is the wet end. */
  A.strip = (g, x, y, o) => { o = o || {}; const s = o.s || 1, w = (o.w || 13) * s, L = (o.len || 92) * s; g.save(); g.translate(x, y); g.rotate(o.rot || 0); g.shadowColor = 'rgba(28,44,84,.25)'; g.shadowBlur = 5; g.shadowOffsetY = 2; rr(g, -w / 2, -L, w, L, 2); g.fillStyle = '#FDFDFB'; g.fill(); g.shadowColor = 'transparent'; g.strokeStyle = 'rgba(74,108,168,.45)'; g.lineWidth = 1; g.stroke(); (o.pads || []).forEach((p, i) => { g.fillStyle = p.color; rr(g, -w / 2 + 1.5, -(i + 1) * (w + 3 * s) - 2, w - 3, w, 1.5); g.fill(); g.strokeStyle = 'rgba(16,34,63,.25)'; g.stroke(); }); g.restore(); };
  /* Wire with a soft sag between two points */
  A.wire = (g, x0, y0, x1, y1, color, o) => { o = o || {}; const sag = o.sag === undefined ? 60 : o.sag, w = o.w || 5; const p = () => { g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0 + (o.dx0 || 0), y0 + sag, x1 + (o.dx1 || 0), y1 + sag, x1, y1); }; g.save(); g.lineCap = 'round'; p(); g.strokeStyle = A.dark(color, 0.35); g.lineWidth = w + 1.6; g.stroke(); p(); g.strokeStyle = color; g.lineWidth = w; g.stroke(); g.translate(-w * 0.16, -w * 0.2); p(); g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = w * 0.25; g.stroke(); g.restore(); };
  /* Point on the same curve, u = 0..1 (for moving charges) */
  A.wireAt = (x0, y0, x1, y1, o, u) => { o = o || {}; const sag = o.sag === undefined ? 60 : o.sag, a = 1 - u, bx = [x0, x0 + (o.dx0 || 0), x1 + (o.dx1 || 0), x1], by = [y0, y0 + sag, y1 + sag, y1], c = [a * a * a, 3 * a * a * u, 3 * a * u * u, u * u * u]; return { x: c[0] * bx[0] + c[1] * bx[1] + c[2] * bx[2] + c[3] * bx[3], y: c[0] * by[0] + c[1] * by[1] + c[2] * by[2] + c[3] * by[3] }; };
  /* Pointing hand used by hints. (x,y) is the fingertip. */
  A.hand = (g, x, y, press) => { g.save(); g.translate(x, y); g.rotate(-0.22); const s = 1.12 - 0.12 * (press || 0); g.scale(s, s); g.shadowColor = 'rgba(16,34,63,.35)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.beginPath(); g.moveTo(-5, 4); g.arc(0, 4, 5.2, Math.PI, 0); g.lineTo(5.2, 21); g.quadraticCurveTo(10, 18.5, 13, 23); g.quadraticCurveTo(18, 21, 20.5, 26); g.quadraticCurveTo(26, 25, 26.5, 31); g.quadraticCurveTo(27, 44, 20, 52); g.lineTo(1, 52); g.quadraticCurveTo(-8, 42, -14, 33); g.quadraticCurveTo(-14, 27, -8, 29); g.lineTo(-5.2, 32); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.shadowColor = 'transparent'; g.strokeStyle = A.C.ink; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); g.beginPath(); g.moveTo(5.2, 21); g.lineTo(5.2, 29); g.moveTo(13, 23); g.lineTo(13, 30); g.moveTo(20.5, 26); g.lineTo(20.5, 32); g.stroke(); g.restore(); };
})();
