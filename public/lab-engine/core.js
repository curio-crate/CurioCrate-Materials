/* eslint-disable */
/* Lab engine: stage, dragging, steps, controls, notebook, zoom lens. Labs call Pondera.lab({...}).
   Ported from the standalone labs. The look of those labs must not change: visual-mode labs get their own look from
   materials.css (class "cc"), never by editing lab.css. */
(function () {
  'use strict';
  const A = window.Art, M = window.Mol, TAU = Math.PI * 2, W = 1000, H = 580, BENCH = 400;
  const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const icon = { back: '<path d="M10 3 5 8l5 5"/>', fwd: '<path d="m6 3 5 5-5 5"/>', reset: '<path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5M3 2.6v2.7h2.7"/>', info: '<circle cx="8" cy="8" r="5.6"/><path d="M8 7.4v3.4M8 5.1v.1"/>', book: '<path d="M3 13V3.5C5 2.6 6.8 2.8 8 4c1.2-1.2 3-1.4 5-.5V13c-2-.8-3.8-.6-5 .5C6.800 12.4 5 12.200 3 13ZM8 4v9.500"/>', close: '<path d="m4 4 8 8M12 4l-8 8"/>', play: '<path d="M5.500 3.500v9l7-4.500z" fill="currentColor"/>', pause: '<path d="M5.500 3.500v9M10.500 3.500v9"/>', check: '<path d="m3 8.500 3.200 3.200L13 5"/>', copy: '<rect x="5.500" y="5.500" width="7.500" height="7.500" rx="1.500"/><path d="M10.500 3H4.500A1.500 1.500 0 0 0 3 4.500v6"/>', undo: '<path d="M6 3 3 6l3 3M3.300 6H9a3.500 3.500 0 0 1 0 7H6"/>' };
  const svg = (n) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon[n]}</svg>`;

  const Pondera = (window.Pondera = { W, H, BENCH, $, esc, svg });
  /* Set by runtime.js: { step(id, index, total), finish(result) } */
  Pondera.hooks = {};
  let stop = null;
  Pondera.stop = () => { if (stop) stop(); stop = null; };
  Pondera.lab = (def) => { def = Object.assign({}, window.LAB || {}, def); const go = () => boot(def); document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', go) : go(); };

  function boot(def) {
    Pondera.stop(); document.title = def.title;
    const off = new AbortController(); let raf = 0, dead = false; stop = () => { dead = true; off.abort(); cancelAnimationFrame(raf); };
    const root = document.getElementById('app'); root.className = 'lab ' + (def.look || '');
    root.innerHTML = `
      <div class="stagewrap">
        <canvas class="stage" aria-hidden="true"></canvas>
        <div class="proxies" role="group" aria-label="Objects on the bench. Press Enter to use one, or arrow keys to move it."></div>
        <header class="top">
          <span class="tile" aria-hidden="true"><i>${def.number === undefined ? '' : esc(def.number)}</i><b>${esc(def.symbol || 'Lb')}</b></span>
          <h1>${esc(def.title)}</h1>
        </header>
        <div class="task"><div class="say" aria-live="polite"></div><div class="stepper"><button class="ico prev" aria-label="Previous step">${svg('back')}</button><div class="pips"></div><button class="ico next" aria-label="Skip this step" title="Skip this step">${svg('fwd')}</button></div><div class="toast" role="status"></div></div>
        <nav class="tools"><button class="pill notebtn" aria-label="Notebook" aria-expanded="false">${svg('book')}<span>Notebook</span></button><button class="pill about" aria-label="Guide">${svg('info')}<span>Guide</span></button><button class="pill reset" aria-label="Reset">${svg('reset')}<span>Reset</span></button></nav>
        <div class="dock" hidden></div>
      </div>
      <aside class="notebook" aria-label="Notebook" hidden><div class="nbhead"><h2>Notebook</h2><button class="ico nbclose" aria-label="Close notebook">${svg('close')}</button></div><div class="nbbody"><div class="nbdata"></div><div class="nbcheck"></div></div></aside>
      <dialog class="guide"></dialog>`;
    const q = (s) => root.querySelector(s), wrap = q('.stagewrap'), cv = q('.stage'), g = cv.getContext('2d'), nb = q('.notebook'), dockEl = q('.dock'), prox = q('.proxies'), dlg = q('.guide');
    const bgc = document.createElement('canvas'); let bgKey = '';
    const errors = []; window.addEventListener('error', (e) => errors.push(e.message), { signal: off.signal });

    /* guide */
    const list = (a) => '<ul>' + a.map((x) => `<li>${x}</li>`).join('') + '</ul>';
    dlg.innerHTML = `<div class="gwrap"><button class="ico gclose" aria-label="Close guide">${svg('close')}</button><h2>${esc(def.title)}</h2><p class="lead">${def.big || ''}</p>
      <h3>By the end you can</h3>${list(def.goals || [])}
      ${def.bench ? `<h3>On the real bench</h3>${list(def.bench)}` : ''}${def.safety ? `<p class="safety"><strong>Safety.</strong> ${def.safety}</p>` : ''}
      ${def.model ? `<details><summary>How this simulation works</summary>${list(def.model)}</details>` : ''}
      <p class="std">Standards: ${esc(def.standards || '')}</p><div class="grow"><button class="pill solid gclose">Start the lab</button><button class="pill explore">Skip the steps and explore</button></div></div>`;
    dlg.querySelectorAll('.gclose').forEach((b) => (b.onclick = () => dlg.close())); dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    q('.about').onclick = () => dlg.showModal(); dlg.querySelector('.explore').onclick = () => { dlg.close(); gotoStep(steps.length); };

    /* ---------- view ---------- */
    let vw = 0, vh = 0, dpr = 1; const view = { s: 1, ox: 0, oy: 0, ready: false }; let nbOpen = false;
    const narrow = () => root.clientWidth < 860;
    const api = { W, H, BENCH, Art: A, Mol: M, Chem: window.Chem, calm, view };
    const toScreen = (x, y) => ({ x: view.ox + x * view.s, y: view.oy + y * view.s }), toWorld = (x, y) => ({ x: (x - view.ox) / view.s, y: (y - view.oy) / view.s });
    function layout(dt) {
      const w = wrap.clientWidth, h = wrap.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
      if (w !== vw || h !== vh || d !== dpr) { vw = w; vh = h; dpr = d; cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.width = w + 'px'; cv.style.height = h + 'px'; view.ready = false; }
      const right = nbOpen && !narrow() ? nb.offsetWidth + 20 : 0; root.style.setProperty('--right', right + 'px');
      const top = narrow() ? 118 : 70, bot = dockEl.hidden ? 14 : dockEl.offsetHeight + 16, aw = w - right, ah = Math.max(80, h - top - bot);
      const s = Math.min(aw / W, ah / H, 1.7), ty = top + (ah - H * s) * (narrow() ? 0.5 : 0.72), tx = (aw - W * s) / 2, k = view.ready && !calm ? 1 - Math.exp(-dt * 9) : 1;
      view.s += (s - view.s) * k; view.ox += (tx - view.ox) * k; view.oy += (ty - view.oy) * k; view.ready = true;
      A.minSize = 12.5 / view.s; view.x0 = -view.ox / view.s; view.x1 = (aw - view.ox) / view.s; view.y0 = -view.oy / view.s; view.y1 = (h - view.oy) / view.s; M.setScale(view.s * dpr);
    }
    function drawBg() {
      const hy = Math.round((view.oy + BENCH * view.s) * dpr), key = [cv.width, cv.height, hy, (view.s * 200) | 0].join();
      if (key !== bgKey) { bgKey = key; bgc.width = cv.width; bgc.height = cv.height; const b = bgc.getContext('2d'); (def.scene || A.scene)(b, cv.width, cv.height, hy, view.s * dpr, Object.assign({ seed: def.number }, def.sceneOptions)); }
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bgc, 0, 0);
    }

    /* ---------- per-run state (rebuilt on reset) ---------- */
    let R, steps, idx, maxIdx, doneT, S, hooks, viewingOld, stepT, touched;
    const nbdata = q('.nbdata'), nbcheck = q('.nbcheck'); api.goto = (n) => gotoStep(n); api.stepIndex = () => idx; api.maxStep = () => maxIdx; api.reset = () => reset(); api.toScreen = toScreen; api.root = root; api.held = () => (down && down.moved ? down.e : null); api.sync = () => syncControls(); api.resort = () => R.ents.sort((a, c) => a.z - c.z || a._n - c._n); api.redraw = () => { bgKey = ''; };
    function fresh() {
      R = { ents: [], tweens: [], timers: [], fx: [], controls: [], widgets: [], hover: null, held: null, focus: null, t: 0, lens: null, clock: null, bubbles: [] };
      prox.innerHTML = ''; dockEl.innerHTML = ''; nbdata.innerHTML = ''; nbcheck.innerHTML = ''; idx = 0; maxIdx = 0; doneT = -1; viewingOld = false; stepT = 0; touched = false; q('.toast').className = 'toast'; R.answers = {}; R.right = 0; R.asked = 0; R.did = 0;
      hooks = def.setup(api) || {}; S = hooks.state || {}; steps = hooks.steps || []; buildPips(); showStep(); toggleNb(false); syncControls();
      window.__lab = { id: def.id, state: S, api, def, model: def.modelFns || hooks.model || {}, entities: R.ents, errors, toScreen: (x, y) => { const r = wrap.getBoundingClientRect(), p = toScreen(x, y); return { x: p.x + r.x, y: p.y + r.y }; },
        screenOf: (id) => { const e = R.ents.find((n) => n.id === id); if (!e) return null; const b = box(e), c = e.grab ? { x: e.x + e.grab[0], y: e.y + e.grab[1] } : { x: b.x + b.w / 2, y: b.y + b.h / 2 }; return window.__lab.toScreen(c.x, c.y); },
        dropScreen: (id, did) => { const e = R.ents.find((n) => n.id === id), d = e && dropsOf(e).find((n) => n.id === did); if (!d) return null; const b = box(e), c = e.grab ? { x: e.grab[0], y: e.grab[1] } : { x: b.x + b.w / 2 - e.x, y: b.y + b.h / 2 - e.y }; return window.__lab.toScreen(val(d.x, d) + c.x, val(d.y, d) + c.y); },
        drops: (id) => { const e = R.ents.find((n) => n.id === id); return e ? dropsOf(e).map((d) => d.id) : []; },
        controls: () => R.controls.map((c) => ({ id: c.id, visible: !c.el.hidden, type: c.type })), setControl: (id, v) => { const c = R.controls.find((n) => n.id === id); if (!c) throw new Error('no control ' + id); c.set(v, true); return true; },
        fast: (sec) => { for (let i = 0, n = Math.round(sec * 60); i < n; i++) tick(1 / 60); render(); return S && S.t; }, stepIndex: () => idx, stepCount: () => steps.length, skipTo: (n) => { gotoStep(n); return idx; }, reset, notebook: (o) => toggleNb(o) };
    }
    const val = (v, a) => (typeof v === 'function' ? v(a, S) : v);
    function reset() { wrap.classList.remove('swap'); void wrap.offsetWidth; if (!calm) wrap.classList.add('swap'); fresh(); say('Everything is back to the start.'); }
    q('.reset').onclick = reset;

    /* ---------- time helpers ---------- */
    api.tween = (sec, fn, o) => { o = o || {}; const t = { t: 0, d: Math.max(0.001, calm ? Math.min(sec, 0.15) : sec), fn, ease: o.ease || A.smooth, done: o.done }; R.tweens.push(t); return t; };
    api.after = (sec, fn) => { const t = { t: sec, fn }; R.timers.push(t); return t; };
    api.cancel = (h) => { R.tweens = R.tweens.filter((x) => x !== h); R.timers = R.timers.filter((x) => x !== h); };
    let toastTimer; const say = (api.say = (msg, kind) => { const t = q('.toast'); t.textContent = msg; t.className = 'toast show ' + (kind || ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = 'toast'), 4200); });

    /* ---------- entities ---------- */
    const box = (e) => { const b = val(e.box, e) || { x: -30, y: -60, w: 60, h: 60 }; return { x: e.x + b.x, y: e.y + b.y, w: b.w, h: b.h }; };
    const isOn = (e) => (e.visible ? !!e.visible(S) : true), can = (e) => isOn(e) && (e.enabled ? !!e.enabled(S) : true) && !!(e.drag || e.tap || e.press);
    const dropsOf = (e) => (e.drops ? val(e.drops, e) : []).filter((d) => !d.when || d.when(S));
    /* add({id,label,x,y,z,box,draw,drag,tap,press,release,drops,home,bounds,axis,...}) */
    api.add = (e) => {
      e = Object.assign({ z: 0, tilt: 0, lift: 0, x: 0, y: 0 }, e); e.hx = e.x; e.hy = e.y; e.tx = e.x; e.ty = e.y; e._n = R.ents.length;
      e.moveTo = (x, y, sec, done) => { e.tx = x; e.ty = y; if (e._mv) api.cancel(e._mv); const x0 = e.x, y0 = e.y; e._mv = api.tween(sec === undefined ? 0.35 : sec, (u) => { if (R.held === e) return; e.x = A.lerp(x0, x, u); e.y = A.lerp(y0, y, u); }, { done: () => { e._mv = null; if (done) done(); } }); };
      e.goHome = (sec, done) => { e.at = null; e.moveTo(e.hx, e.hy, sec, done); };
      if (e.drag || e.tap || e.press) {
        const b = $(`<button class="proxy" type="button"></button>`); b.setAttribute('aria-label', e.label || e.id); e._b = b; prox.appendChild(b);
        b.addEventListener('focus', () => { R.focus = e; }); b.addEventListener('blur', () => { if (R.focus === e) { R.focus = null; e._sel = null; } });
        b.addEventListener('keydown', (ev) => keyOn(e, ev)); b.addEventListener('keyup', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && e._kp) { e._kp = false; if (e.release) e.release(e, S); } });
        b.addEventListener('click', (ev) => { if (ev.detail === 0 && !e._kd) act(e); e._kd = false; });
      }
      R.ents.push(e); R.ents.sort((a, c) => a.z - c.z || a._n - c._n); return e;
    };
    api.get = (id) => R.ents.find((e) => e.id === id);
    api.remove = (e) => { R.ents = R.ents.filter((n) => n !== e); if (e._b) e._b.remove(); if (R.held === e) R.held = null; if (R.hover === e) R.hover = null; };
    function use() { touched = true; stepT = 0; }
    function act(e) { if (!can(e)) return; use(); if (e.tap) e.tap(e, S); else { const d = dropsOf(e); if (d.length) dropOn(e, d[0]); else if (e.press) { e.press(e, S); api.after(0.35, () => e.release && e.release(e, S)); } } }
    function keyOn(e, ev) {
      if (!can(e)) return; const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (dir) {
        ev.preventDefault(); use(); const d = dropsOf(e); if (e.key) { e.key(dir[0], dir[1], e, S); return; }
        if (e.drag && d.length && !e.free) { let i = d.findIndex((n) => n.id === e._sel); i = (i + (dir[0] + dir[1] > 0 ? 1 : -1) + d.length) % d.length; if (i < 0 || Number.isNaN(i)) i = 0; e._sel = d[i].id; say('Press Enter to move it: ' + (d[i].label || d[i].id)); return; }
        if (e.drag) { if (e.start) e.start(e, S); moveEnt(e, e.x + dir[0] * 14, e.y + dir[1] * 14); if (e.move) e.move(e, S); if (e.end) e.end(e, S); }
      } else if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault(); e._kd = true; const d = dropsOf(e).find((n) => n.id === e._sel); if (d) { e._sel = null; use(); dropOn(e, d); return; }
        if (e.press && !e.tap) { if (!e._kp) { e._kp = true; use(); e.press(e, S); } } else if (!ev.repeat) act(e);
      }
    }
    function moveEnt(e, x, y) { const b = val(e.bounds, e); if (e.axis === 'x') y = e.y; if (e.axis === 'y') x = e.x; if (b) { x = A.clamp(x, b[0], b[2]); y = A.clamp(y, b[1], b[3]); } else { x = A.clamp(x, view.x0 + 8, view.x1 - 8); y = A.clamp(y, view.y0 + 40, view.y1 - 4); } e.x = x; e.y = y; }
    function dropOn(e, d) { e.moveTo(val(d.x, d), val(d.y, d), 0.24, () => { e.at = d.id; if (d.on) d.on(e, S, d); }); }

    /* pointer */
    let down = null; const pt = (ev) => { const r = cv.getBoundingClientRect(); return toWorld(ev.clientX - r.left, ev.clientY - r.top); };
    function pick(p, pad) { for (const m of [0, pad]) for (let i = R.ents.length - 1; i >= 0; i--) { const e = R.ents[i]; if (!can(e)) continue; if (e.hit ? e.hit(p, e, m) : (() => { const b = box(e); return p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m; })()) return e; if (!pad) break; } return null; }
    cv.addEventListener('pointerdown', (ev) => {
      if (ev.button) return; const p = pt(ev), e = pick(p, ev.pointerType === 'mouse' ? 6 / view.s : 16 / view.s); if (!e) return; ev.preventDefault(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      try { cv.setPointerCapture(ev.pointerId); } catch (_) {} down = { e, dx: e.x - p.x, dy: e.y - p.y, sx: ev.clientX, sy: ev.clientY, moved: false, id: ev.pointerId, px: e.x }; use(); if (e.press) e.press(e, S); if (e.drag) { R.held = e; }
    });
    cv.addEventListener('pointermove', (ev) => {
      const p = pt(ev); if (!down) { R.hover = ev.pointerType === 'mouse' ? pick(p, 0) : null; cv.style.cursor = R.hover ? (R.hover.cursor || (R.hover.drag ? 'grab' : 'pointer')) : 'default'; return; } if (ev.pointerId !== down.id) return;
      const e = down.e; if (!down.moved && Math.hypot(ev.clientX - down.sx, ev.clientY - down.sy) > 5) { down.moved = true; if (e.drag) { if (e._mv) { api.cancel(e._mv); e._mv = null; } e._from = { x: e.x, y: e.y, at: e.at }; e.at = null; if (e.start) e.start(e, S); } }
      if (down.moved && e.drag) { cv.style.cursor = 'grabbing'; const ox = e.x; moveEnt(e, p.x + down.dx, p.y + down.dy); e._vx = (e._vx || 0) * 0.6 + (e.x - ox) * 0.4; if (e.move) e.move(e, S); }
    });
    const up = (ev) => {
      if (!down || (ev && ev.pointerId !== down.id)) return; const { e, moved } = down; down = null; R.held = null; cv.style.cursor = 'default'; use(); if (e.release) e.release(e, S);
      if (!moved) { if (e.tap && ev && ev.type === 'pointerup') e.tap(e, S); return; } if (!e.drag) return;
      const d = nearest(e); if (d) { dropOn(e, d); } else { if (e.home !== false && e.drops) e.goHome(); else if (e.home) e.goHome(); if (e.miss) e.miss(e, S); } if (e.end) e.end(e, S);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    function nearest(e) { let best = null, bd = 1e9; dropsOf(e).forEach((d) => { const dd = Math.hypot(e.x - val(d.x, d), e.y - val(d.y, d)); if (dd < (d.r || 70) && dd < bd) { bd = dd; best = d; } }); return best; }

    /* ---------- effects ---------- */
    api.fx = {
      drop: (o) => R.fx.push(Object.assign({ k: 'drop', r: 4.5, color: A.C.water, vy: 40, t: 0 }, o)),
      burst: (x, y, n, color, o) => { o = o || {}; for (let i = 0; i < (n || 8); i++) { const a = -Math.PI * Math.random(), v = (o.v || 90) * (0.4 + Math.random()); R.fx.push({ k: 'bit', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (o.r || 2.2) * (0.6 + Math.random() * 0.8), color: color || A.C.water, life: o.life || 0.6, t: 0, g: o.g === undefined ? 420 : o.g }); } },
      puff: (x, y, o) => { o = o || {}; R.fx.push({ k: 'puff', x: x + (Math.random() - 0.5) * (o.w || 20), y, vx: (Math.random() - 0.5) * 9 + (o.wind || 0), vy: -(o.v || 26) * (0.7 + Math.random() * 0.6), r: o.r || 9, life: o.life || 1.8, t: 0, a: o.a || 0.3, color: o.color || '#FFFFFF' }); },
      spark: (x, y) => { if (calm) return; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU - 0.6; R.fx.push({ k: 'spark', x, y, vx: Math.cos(a) * 80, vy: Math.sin(a) * 80, r: 9, life: 0.8, t: 0 }); } },
      ring: (x, y, color) => R.fx.push({ k: 'ring', x, y, life: 0.6, t: 0, color: color || A.C.blue })
    };
    function stepFx(dt) { for (const f of R.fx) { f.t += dt; if (f.k === 'drop') { f.vy += 900 * dt; f.y += f.vy * dt; if (f.y >= f.to) { f.dead = true; if (f.splash !== false) api.fx.burst(f.x, f.to, 4, f.color, { v: 46, r: 1.6, life: 0.35 }); if (f.done) f.done(); } } else { if (f.g) f.vy += f.g * dt; if (f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; } if (f.t > f.life) f.dead = true; } } R.fx = R.fx.filter((f) => !f.dead); }
    function drawFx() { for (const f of R.fx) { const u = f.t / (f.life || 1); if (f.k === 'drop') A.drop(g, f.x, f.y, f.r, f.color); else if (f.k === 'bit') { g.fillStyle = A.alpha(f.color, 1 - u); g.beginPath(); g.arc(f.x, f.y, f.r, 0, TAU); g.fill(); } else if (f.k === 'puff') { const r = f.r * (0.6 + u * 1.6), a = f.a * Math.sin(Math.PI * Math.min(1, u * 1.05)); g.fillStyle = A.rad(g, f.x, f.y, 0, r, [[0, A.alpha(f.color, a)], [1, A.alpha(f.color, 0)]]); g.beginPath(); g.arc(f.x, f.y, r, 0, TAU); g.fill(); } else if (f.k === 'spark') { g.globalAlpha = 1 - u; A.spark(g, f.x, f.y, f.r * (1 - u * 0.5), A.C.spark, u * 2); g.globalAlpha = 1; } else if (f.k === 'ring') { g.strokeStyle = A.alpha(f.color, 1 - u); g.lineWidth = 3; g.beginPath(); A.ell(g, f.x, f.y, 20 + u * 40, (20 + u * 40) * 0.3); g.stroke(); } } }
    /* Bubble stream. update(dt, {rate per second, x0, x1, y0 source, y1 surface, size, speed}); draw inside a vessel's liquid.inside */
    api.bubbles = () => { const B = { l: [], acc: 0 }; B.update = (dt, o) => { B.acc += (o.rate || 0) * dt; while (B.acc > 1) { B.acc--; if (B.l.length < (o.max || 160)) B.l.push({ x: A.lerp(o.x0, o.x1, Math.random()), y: o.y0 - Math.random() * (o.spread || 0), r: (o.size || 3) * (0.45 + Math.random() * 0.8), p: Math.random() * 6, v: (o.speed || 70) * (0.7 + Math.random() * 0.6) }); } for (const b of B.l) { b.y -= b.v * dt; b.p += dt * 6; b.x += Math.sin(b.p) * 9 * dt; b.r += dt * 0.5; } if (o.y1 !== undefined) B.y1 = o.y1; B.l = B.l.filter((b) => b.y > B.y1 + b.r * 0.4); }; B.draw = (gg) => B.l.forEach((b) => A.bubble(gg, b.x, b.y, b.r)); B.clear = () => { B.l = []; }; return B; };

    /* ---------- zoom lens ---------- */
    api.lens = (o) => {
      const L = { sims: {}, grow: 0, key: null, r: o.r || 88, off: [98, -116], flip: 1, kick: 0, vf: 1 };
      const home = o.home || { x: 60, y: 520 };
      L.e = api.add({ id: 'lens', label: o.label || 'Zoom lens: see the particles', x: home.x, y: home.y, z: 900, drag: true, free: true, box: () => (L.grow > 0.5 ? { x: -24, y: -24, w: 48, h: 48 } : { x: -36, y: -36, w: 72, h: 72 }), hideTag: true,
        hit: (p, e, m) => Math.hypot(p.x - e.x, p.y - e.y) < 34 + m || (L.grow > 0.5 && Math.hypot(p.x - L.bx, p.y - L.by) < L.r + m),
        tap: (e) => { if (e.out) { e.out = false; e.goHome(0.4); } else if (o.auto) { const a = val(o.auto); e.out = true; e.moveTo(a.x, a.y, 0.5); } }, start: (e) => { e.out = true; }, end: (e) => { if (Math.hypot(e.x - home.x, e.y - home.y) < 60) { e.out = false; e.goHome(0.2); } }, visible: o.visible, draw: () => {} });
      L.sim = (k) => { if (!L.sims[k]) { const sc = o.scenes[k]; L.sims[k] = sc.make ? sc.make(S) : null; } return L.sims[k]; };
      L.update = (dt) => { const e = L.e; if (!isOn(e)) return; L.grow += ((e.out ? 1 : 0) - L.grow) * Math.min(1, dt * 9); if (calm) L.grow = e.out ? 1 : 0; L.key = e.out ? o.look({ x: e.x, y: e.y }, S) : null; if (L.key && !o.scenes[L.key]) L.key = null; if (L.key !== L.last) { L.last = L.key; L.fade = 0; } L.fade = Math.min(1, (L.fade || 0) + dt * 5); if (L.key) { const sc = o.scenes[L.key], sm = L.sim(L.key); if (sm && sm.update) sm.update(dt); if (sc.update) sc.update(sm, dt, S); }
        const wantF = e.x + 108 + L.r > view.x1 - 8 ? -1 : 1, wantV = e.y - 112 - L.r - 40 < view.y0 + 78 / view.s ? 0 : 1; L.flip += (wantF - L.flip) * Math.min(1, dt * 10); L.vf += (wantV - L.vf) * Math.min(1, dt * 10); L.bx = e.x + 108 * L.flip * L.grow + (1 - L.vf) * 22 * L.flip; L.by = e.y + A.lerp(24, -112, L.vf) * L.grow; };
      L.draw = () => {
        const e = L.e; if (!isOn(e)) return; const k = L.grow, r = A.lerp(27, L.r, k), x = L.bx, y = L.by, t = R.t; g.save();
        if (k > 0.05) { const an = Math.atan2(y - e.y, x - e.x), d = Math.hypot(x - e.x, y - e.y), rr = 13; if (d > r) { const b = Math.acos(A.clamp((r - rr) / d, -1, 1)); g.beginPath(); g.moveTo(e.x + Math.cos(an + Math.PI - (Math.PI - b)) * rr, e.y + Math.sin(an + b) * rr); g.lineTo(x + Math.cos(an + b) * r, y + Math.sin(an + b) * r); g.lineTo(x + Math.cos(an - b) * r, y + Math.sin(an - b) * r); g.lineTo(e.x + Math.cos(an - b) * rr, e.y + Math.sin(an - b) * rr); g.closePath(); g.fillStyle = `rgba(255,255,255,${0.42 * k})`; g.fill(); } g.strokeStyle = A.C.ink; g.lineWidth = 2.4; g.beginPath(); g.arc(e.x, e.y, rr, 0, TAU); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.arc(e.x, e.y, rr - 2, 0, TAU); g.stroke(); }
        const orbit = (a0, a1) => { g.save(); g.translate(x, y); g.rotate(-0.2); g.strokeStyle = A.C.blue; g.lineWidth = 2.6; g.beginPath(); A.ell(g, 0, r * 0.1, r * 1.24, r * 0.34, a0, a1); g.stroke(); g.restore(); };
        const sa = (calm ? 0.6 : t * 0.7) % TAU, sp = () => { const c = Math.cos(sa) * r * 1.24, s = Math.sin(sa) * r * 0.34 + r * 0.1, ca = Math.cos(-0.2), sn = Math.sin(-0.2); g.fillStyle = A.C.spark; g.beginPath(); g.arc(x + c * ca - s * sn, y + c * sn + s * ca, 5.6, 0, TAU); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); };
        orbit(Math.PI, TAU); if (sa > Math.PI) sp();
        g.shadowColor = 'rgba(16,34,63,.28)'; g.shadowBlur = 18; g.shadowOffsetY = 6; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r + 5, 0, TAU); g.fill(); g.shadowColor = 'transparent';
        g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); const sc = L.key && o.scenes[L.key], bg = (sc && val(sc.bg)) || '#E4EEFC'; g.fillStyle = A.rad(g, x, y, 0, r, [[0, A.light(bg, 0.55)], [1, bg]]); g.fillRect(x - r, y - r, r * 2, r * 2);
        if (sc) { g.translate(x, y); g.scale(L.r / 100, L.r / 100); g.globalAlpha = L.fade; const sm = L.sims[L.key]; if (sm && sm.draw) sm.draw(g); if (sc.draw) sc.draw(g, sm, t, S); }
        else if (k > 0.6) { A.text(g, 'Drag me over', x, y - 10, { size: 15, color: A.C.ink2 }); A.text(g, 'something', x, y + 11, { size: 15, color: A.C.ink2 }); }
        else { g.translate(x, y); M.draw(g, 'H2O', 0, 0, { s: 1.25, a: 0.3 }); }
        g.restore();
        g.strokeStyle = 'rgba(16,34,63,.3)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, r + 5, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r - 7, 3.5, 4.4); g.stroke();
        orbit(0, Math.PI); if (sa <= Math.PI) sp();
        if (k < 0.3) { A.text(g, 'Zoom in', x, y + r + 21, { size: 15, weight: 600, halo: true }); }
        else if (sc && k > 0.8) { const lab = val(sc.label), kinds = sc.key === false ? [] : sc.key || (L.sims[L.key] && L.sims[L.key].species ? L.sims[L.key].species() : []); if (lab) A.tag(g, lab, x, y - r - 24, { size: 15, weight: 600 });
          if (kinds.length) { const fs = Math.max(13.5, A.minSize), rowH = Math.max(27, fs + 11), list = kinds.slice(0, 7); g.font = A.font(fs, 500); let wd = 0; list.forEach((n) => { wd = Math.max(wd, g.measureText(M.T[n] ? M.T[n].name : n).width); }); wd += 54; const h = list.length * rowH + 10; let kx = L.flip > 0 ? x + r + 20 : x - r - 20 - wd; if (kx + wd > view.x1 - 6) kx = x - r - 20 - wd; if (kx < view.x0 + 6) kx = x + r + 20; const ky = y - h / 2; g.fillStyle = 'rgba(255,255,255,.94)'; g.shadowColor = 'rgba(16,34,63,.16)'; g.shadowBlur = 8; A.rr(g, kx, ky, wd, h, 12); g.fill(); g.shadowColor = 'transparent'; list.forEach((n, i) => { const cy = ky + 5 + rowH * (i + 0.5), rr = (M.T[n] && M.T[n].r) || 12; if (M.T[n]) M.draw(g, n, kx + 23, cy, { s: Math.min(1, 14 / rr) }); A.text(g, M.T[n] ? M.T[n].name : n, kx + 44, cy + 1, { size: fs, align: 'left' }); }); } }
        g.restore();
      };
      R.lens = L; return L;
    };

    /* ---------- dock controls ---------- */
    function control(c, el) { c.el = el; el.classList.add('ctl'); R.controls.push(c); dockEl.appendChild(el); return c; }
    const stepNo = (f) => (f === undefined ? 0 : typeof f === 'number' ? f : Math.max(0, steps.findIndex((s) => s.id === f)));
    function syncControls() { if (!steps) return; let any = false; for (const c of R.controls) { const v = maxIdx >= stepNo(c.from) && (!c.when || !!c.when(S)); if (c.el.hidden === v) { c.el.hidden = !v; if (v && R.t > 0.5 && !calm) { c.el.classList.remove('arrive'); void c.el.offsetWidth; c.el.classList.add('arrive'); } } if (v) any = true; const dis = c.enabled ? !c.enabled(S) : false; if (dis !== c._dis) { c._dis = dis; c.el.classList.toggle('off', dis); c.el.querySelectorAll('input,button').forEach((n) => (n.disabled = dis)); } if (c.sync) c.sync(); } if (dockEl.hidden === any) dockEl.hidden = !any; }
    api.dock = {
      /* slider({id,label,min,max,step,value,unit,fmt,on,from,when,enabled,ends:[left,right]}) */
      slider: (o) => { const el = $(`<div class="slider"><label for="c-${o.id}">${esc(o.label)}</label><output for="c-${o.id}"></output><input type="range" id="c-${o.id}" min="${o.min}" max="${o.max}" step="${o.step || 1}">${o.ends ? `<div class="ends"><span>${esc(o.ends[0])}</span><span>${esc(o.ends[1])}</span></div>` : ''}</div>`), inp = el.querySelector('input'), out = el.querySelector('output'), f = o.fmt || ((v) => v + (o.unit ? ' ' + o.unit : '')); const c = Object.assign({ type: 'slider' }, o); const show = () => { const v = +inp.value; out.textContent = f(v); inp.setAttribute('aria-valuetext', f(v)); inp.style.setProperty('--p', ((v - o.min) / (o.max - o.min)) * 100 + '%'); }; c.set = (v, fire) => { inp.value = v; c.value = +inp.value; show(); if (fire) { use(); if (o.on) o.on(c.value, S); } }; inp.addEventListener('input', () => { c.value = +inp.value; show(); use(); if (o.on) o.on(c.value, S); }); control(c, el); c.set(o.value === undefined ? o.min : o.value); return c; },
      /* choice({id,label,options:[{id,label,swatch}],value,on}) */
      choice: (o) => { const el = $(`<fieldset class="choice"><legend>${esc(o.label)}</legend><div class="seg">${o.options.map((p) => `<label><input type="radio" name="c-${o.id}" value="${esc(p.id)}"><span>${p.swatch ? `<i style="background:${p.swatch}"></i>` : ''}${esc(p.label)}</span></label>`).join('')}</div></fieldset>`); const c = Object.assign({ type: 'choice' }, o); c.set = (v, fire) => { c.value = v; el.querySelectorAll('input').forEach((n) => (n.checked = n.value === String(v))); if (fire) { use(); if (o.on) o.on(v, S); } }; el.addEventListener('change', (e) => { c.value = e.target.value; use(); if (o.on) o.on(c.value, S); }); control(c, el); c.set(o.value); return c; },
      /* button({id,label,on,primary}) label may be a function of state */
      button: (o) => { const el = $(`<div class="btnwrap"><button type="button" class="pill ${o.primary === false ? '' : 'solid'}"></button></div>`), b = el.firstChild; const c = Object.assign({ type: 'button' }, o); c.set = () => { if (!b.disabled) { use(); o.on(S); } }; b.onclick = () => c.set(); c.sync = () => { const l = val(o.label, S); if (l !== c._l) { c._l = l; b.textContent = l; } }; control(c, el); c.sync(); return c; },
      toggle: (o) => { const el = $(`<label class="toggle"><input type="checkbox" role="switch"><span class="track"></span><span class="tl">${esc(o.label)}</span></label>`), i = el.firstChild; const c = Object.assign({ type: 'toggle' }, o); c.set = (v, fire) => { i.checked = !!v; c.value = !!v; if (fire) { use(); if (o.on) o.on(!!v, S); } }; i.addEventListener('change', () => { c.value = i.checked; use(); if (o.on) o.on(i.checked, S); }); control(c, el); c.set(o.value); return c; },
      /* clock({fmt, speeds:[1,10], value}) adds play/pause and speed; read api.clock.rate (0 when paused) */
      clock: (o) => { o = o || {}; const sp = o.speeds || [1, 4], el = $(`<div class="clock"><button type="button" class="ico pp"></button><span class="time"></span>${sp.length > 1 ? `<div class="seg small" role="group" aria-label="Speed">${sp.map((v) => `<button type="button" data-v="${v}">${v}×</button>`).join('')}</div>` : ''}</div>`), pp = el.querySelector('.pp'); const c = Object.assign({ type: 'clock', id: 'clock', paused: false, speed: o.value || sp[0], rate: 0 }, o); const sh = () => { pp.innerHTML = svg(c.paused ? 'play' : 'pause'); pp.setAttribute('aria-label', c.paused ? 'Play' : 'Pause'); el.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.v === c.speed)); c.rate = c.paused ? 0 : c.speed; }; pp.onclick = () => { c.paused = !c.paused; use(); sh(); }; el.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { c.speed = +b.dataset.v; c.paused = false; use(); sh(); })); c.set = (v) => { if (typeof v === 'number') c.speed = v; else c.paused = v === false; sh(); }; const tm = el.querySelector('.time'); c.sync = () => { const s = o.fmt ? o.fmt(S) : ''; if (s !== c._s) { c._s = s; tm.textContent = s; } }; control(c, el); sh(); api.clock = c; return c; }
    };

    /* ---------- notebook ---------- */
    function toggleNb(on) { nbOpen = on === undefined ? !nbOpen : on; nb.hidden = !nbOpen && !narrow(); root.classList.toggle('nb', nbOpen); q('.notebtn').setAttribute('aria-expanded', nbOpen); if (nbOpen) R.widgets.forEach((w) => (w.dirty = true)); }
    q('.notebtn').onclick = () => { toggleNb(); if (narrow()) nb.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); }; q('.nbclose').onclick = () => toggleNb(false);
    api.openNotebook = () => { if (!nbOpen) toggleNb(true); };
    const widget = (w, el) => { w.el = el; w.dirty = true; R.widgets.push(w); nbdata.appendChild(el); return w; };
    api.graph = (o) => { const w = window.Graph.make(o); w.dirty = true; R.widgets.push(w); nbdata.appendChild(w.el); return w; };
    /* table({id,title,cols:[{key,label,unit,dp}],max,empty}) -> {add(row), rows, clear()} */
    api.table = (o) => {
      const el = $(`<section class="tbl"><div class="wh"><h3>${esc(o.title)}</h3><button class="ico cp" title="Copy as a table" aria-label="Copy ${esc(o.title)}">${svg('copy')}</button><button class="ico un" title="Remove the last row" aria-label="Remove the last row">${svg('undo')}</button></div><div class="tw"><table><thead><tr>${o.cols.map((c) => `<th scope="col">${esc(c.label)}${c.unit ? `<small>${esc(c.unit)}</small>` : ''}</th>`).join('')}</tr></thead><tbody></tbody></table><p class="empty">${esc(o.empty || 'Your measurements will appear here.')}</p></div></section>`);
      const w = { rows: [], fmt: (c, r) => { const v = r[c.key]; return v === undefined || v === null ? '' : typeof v === 'number' ? v.toFixed(c.dp === undefined ? 1 : c.dp) : String(v); } };
      w.add = (r) => { w.rows.push(r); if (o.max && w.rows.length > o.max) w.rows.shift(); w.fresh = true; w.dirty = true; api.openNotebook(); if (o.on) o.on(w.rows, S); }; w.clear = () => { w.rows = []; w.dirty = true; if (o.on) o.on(w.rows, S); };
      w.render = () => { el.querySelector('tbody').innerHTML = w.rows.map((r, i) => `<tr class="${i === w.rows.length - 1 && w.fresh ? 'new' : ''}">${o.cols.map((c) => `<td>${r[c.key + 'Swatch'] ? `<i style="background:${r[c.key + 'Swatch']}"></i>` : ''}${esc(w.fmt(c, r))}</td>`).join('')}</tr>`).join(''); w.fresh = false; el.querySelector('.empty').hidden = w.rows.length > 0; el.querySelectorAll('.cp,.un').forEach((b) => (b.hidden = !w.rows.length)); };
      el.querySelector('.cp').onclick = () => { const t = [o.cols.map((c) => c.label + (c.unit ? ` (${c.unit})` : '')).join('\t')].concat(w.rows.map((r) => o.cols.map((c) => w.fmt(c, r)).join('\t'))).join('\n'); const ok = () => say('Copied. Paste it into a spreadsheet.'); const bad = () => { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); ok(); } catch (_) { say('Your browser blocked copying.', 'warn'); } a.remove(); }; navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(t).then(ok, bad) : bad(); };
      el.querySelector('.un').onclick = () => { w.rows.pop(); w.dirty = true; if (o.on) o.on(w.rows, S); }; return widget(w, el);
    };
    /* bars({title,unit,max,items:[{id,label,color,value}],dp}) horizontal bars -> set({id:value}) */
    api.bars = (o) => { const el = $(`<section class="bars"><h3>${esc(o.title)}</h3>${o.items.map((i) => `<div class="bar" data-id="${i.id}"><span class="bl">${esc(i.label)}</span><span class="bt"><i style="background:${i.color}"></i></span><span class="bv"></span></div>`).join('')}${o.note ? `<p class="note">${o.note}</p>` : ''}</section>`); const w = { v: {}, max: o.max, items: o.items }; o.items.forEach((i) => (w.v[i.id] = i.value || 0)); w.set = (v) => { Object.assign(w.v, v); w.dirty = true; }; w.render = () => { const mx = w.max || Math.max(1e-9, ...o.items.map((i) => Math.abs(w.v[i.id]))); o.items.forEach((i) => { const r = el.querySelector(`[data-id="${i.id}"]`), v = w.v[i.id]; r.querySelector('i').style.width = A.clamp((Math.abs(v) / mx) * 100, 0, 100) + '%'; r.querySelector('.bv').textContent = (o.fmt ? o.fmt(v, i) : v.toFixed(o.dp === undefined ? 1 : o.dp)) + (o.unit ? ' ' + o.unit : ''); }); }; return widget(w, el); };
    /* html({title, render: s => html}) for anything else, re-rendered when .dirty is set */
    api.html = (o) => { const el = $(`<section class="free">${o.title ? `<h3>${esc(o.title)}</h3>` : ''}<div></div></section>`), d = el.lastChild; const w = { el }; w.render = () => { const h = o.render(S); if (h !== w._h) { w._h = h; d.innerHTML = h; if (o.after) o.after(d, S); } }; return widget(w, el); };

    /* ---------- steps ---------- */
    function buildPips() { const p = q('.pips'); p.innerHTML = steps.map(() => '<i></i>').join('') + (hooks.check && hooks.check.length ? '<i class="last"></i>' : ''); }
    function showStep() {
      const t = q('.say'), st = steps[idx]; const text = st ? val(st.say) : hooks.check && hooks.check.length && !R.finished ? 'Now explain what you saw.' : R.finished ? 'Lab complete. Keep exploring.' : 'Explore freely.';
      t.innerHTML = `<p>${text}</p>${st && st.note ? `<small>${val(st.note)}</small>` : ''}${st && st.warn ? `<small class="warn"><strong>Safety.</strong> ${val(st.warn)}</small>` : ''}`; if (st && (st.next || st.tip) && idx === maxIdx) { const row = $('<div class="stepacts"></div>'); if (st.next) { const b = $(`<button type="button" class="pill solid">Next</button>`); b.onclick = () => { use(); st.next(S); }; row.appendChild(b); } if (st.tip) { const b = $(`<button type="button" class="pill">Hint</button>`); b.onclick = () => { b.replaceWith($(`<small class="tipt">${st.tip}</small>`)); }; row.appendChild(b); } t.appendChild(row); } if (Pondera.hooks.step) Pondera.hooks.step(st ? st.id : '', idx, steps.length); if (!calm) { t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); }
      q('.pips').querySelectorAll('i').forEach((n, i) => { n.className = (n.classList.contains('last') ? 'last ' : '') + (i < maxIdx || (R.finished && i === steps.length) ? 'done ' : '') + (i === idx ? 'now' : ''); });
      const pv = q('.prev'), nx = q('.next'); pv.disabled = idx === 0; nx.disabled = idx >= steps.length; nx.setAttribute('aria-label', idx < maxIdx ? 'Next step' : 'Skip this step'); nx.title = nx.getAttribute('aria-label');
      stepT = 0; touched = false; doneT = -1; viewingOld = idx < maxIdx; R.stepText = text; if (!st) showCheck();
    }
    function gotoStep(n) { n = A.clamp(n, 0, steps.length); while (maxIdx < n) { const st = steps[maxIdx]; if (st.auto && !(st.done && st.done(S))) st.auto(S); maxIdx++; const e = steps[maxIdx]; if (e && e.enter) e.enter(S); } idx = n; showStep(); syncControls(); }
    q('.prev').onclick = () => gotoStep(idx - 1); q('.next').onclick = () => gotoStep(idx + 1);
    function runSteps(dt) { const st = steps[idx]; stepT += dt; if (!st) return; if (viewingOld) return; if (typeof st.say === 'function') { const x = val(st.say); if (x !== R.stepText) { R.stepText = x; q('.say p').innerHTML = x; } } if (doneT < 0) { if (st.done && st.done(S)) { doneT = 0; R.did++; const now = q('.pips').children[idx]; if (now) now.classList.add('done'); const at = st.hint && (st.hint.tap || st.hint.drag); const e = at && api.get(at); if (e) { const b = box(e); api.fx.spark(b.x + b.w / 2, b.y + b.h * 0.3); } } } else { doneT += dt; if (doneT > (st.wait === undefined ? 0.9 : st.wait)) { idx++; maxIdx = Math.max(maxIdx, idx); const n = steps[idx]; if (n && n.enter) n.enter(S); showStep(); syncControls(); } } }

    /* Questions. c: { id, q, hint, options:[{t,ok,why}] } or { id, q, hint, why, num:{ unit, check(v) -> true|false|'reason it can't be checked', answer() } }.
       The first answer is the one that counts; students then try until they get it. */
    function askOne(c, o) {
      nbcheck.innerHTML = ''; const key = c.id || 'q' + (R.asked + 1); let first = true, tries = 0; R.asked++;
      const el = $(`<section class="ask"><h3>${o.head}</h3><p class="qq">${c.q}</p>${c.hint ? '<button type="button" class="pill hintb">Hint</button>' : ''}<div class="opts"></div><p class="why" role="status"></p><button class="pill solid go" hidden>${o.go}</button></section>`), ops = el.querySelector('.opts'), why = el.querySelector('.why'), go = el.querySelector('.go');
      const mark = (v, ok) => { if (first) { first = false; R.answers[key] = v; if (ok) R.right++; } if (ok) { el.classList.add('solved'); go.hidden = false; } setTimeout(() => el.scrollIntoView({ block: 'end', behavior: calm ? 'auto' : 'smooth' }), 30); };
      if (c.hint) el.querySelector('.hintb').onclick = (e) => e.target.replaceWith($(`<p class="note">${c.hint}</p>`));
      if (c.num) {
        const f = $(`<div class="numq"><input type="text" inputmode="decimal" autocomplete="off" aria-label="Your answer${c.num.unit ? ' in ' + esc(c.num.unit) : ''}"><span>${esc(c.num.unit || '')}</span><button type="button" class="pill">Check</button></div>`), inp = f.querySelector('input');
        const go1 = () => { if (el.classList.contains('solved')) return; const v = Number(inp.value.trim().replace(/\u2212/g, '-').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.')); if (!inp.value.trim() || !isFinite(v)) { why.textContent = 'Type a number.'; return; } const r = c.num.check(v);
          if (typeof r === 'string') { why.textContent = r; return; } tries++; f.classList.toggle('right', r); f.classList.toggle('wrong', !r); why.innerHTML = (r ? '<strong>Yes.</strong> ' + (c.why || '') : '<strong>Not quite.</strong> Try again.'); mark(v, r); if (r) { inp.readOnly = true; f.querySelector('button').hidden = true; } else if (tries >= 2) { const b = $('<button type="button" class="pill">Show the answer</button>'); b.onclick = () => { why.innerHTML = 'The answer is ' + esc(c.num.answer()) + '. ' + (c.why || ''); el.classList.add('solved'); f.querySelector('button').hidden = true; go.hidden = false; }; why.append(' ', b); } };
        f.querySelector('button').onclick = go1; inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go1(); } }; ops.appendChild(f);
      } else c.options.forEach((p, i) => { const b = $(`<button type="button" class="opt"><span class="mk"></span><span>${p.t}</span></button>`); b.onclick = () => { if (el.classList.contains('solved')) return; b.classList.add(p.ok ? 'right' : 'wrong'); b.querySelector('.mk').innerHTML = svg(p.ok ? 'check' : 'close'); why.innerHTML = (p.ok ? '<strong>Yes.</strong> ' : '<strong>Not quite.</strong> ') + (p.why || ''); mark(i, !!p.ok); }; ops.appendChild(b); });
      go.onclick = () => o.done(); nbcheck.appendChild(el); setTimeout(() => el.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }), 60);
    }
    /* A question asked in the middle of a lab */
    api.ask = (c, done) => { api.openNotebook(); askOne(c, { head: 'Question', go: 'Continue', done: () => { nbcheck.innerHTML = ''; if (done) done(); if (idx >= steps.length) showCheck(); } }); };
    /* questions at the end */
    function showCheck() {
      const Q = hooks.check || []; if (nbcheck.childElementCount || R.finished) return; if (!Q.length && !def.finishPanel) return; if (R.t > 0.2) api.openNotebook(); let i = 0;
      const ask = () => askOne(Q[i], { head: Q.length > 2 ? `Explain it, ${i + 1} of ${Q.length}` : i === 0 ? 'Explain it' : 'And one more', go: i < Q.length - 1 ? 'Next question' : 'Finish', done: () => { i++; if (i < Q.length) ask(); else finish(); } });
      const finish = () => { R.finished = true; const score = def.look && R.asked ? `<p>You got ${R.right} of ${R.asked} right on the first try.</p>` : ''; nbcheck.innerHTML = `<section class="fin"><svg viewBox="-12 -12 24 24" width="34" height="34" aria-hidden="true"><path d="M0-11Q1.500-1.500 11 0 1.500 1.500 0 11-1.500 1.500-11 0-1.500-1.500 0-11Z" fill="#F5B23B"/></svg><h3>${esc(def.title)}, done</h3><p>${def.takeaway || ''}</p>${score}<button type="button" class="pill solid again">Run it again</button></section>`; nbcheck.querySelector('.again').onclick = reset; if (Pondera.hooks.finish) Pondera.hooks.finish({ steps: R.did, correct: R.right, asked: R.asked, answers: Object.assign({}, R.answers) }); idx = steps.length; showStep(); };
      if (Q.length) ask(); else finish();
    }

    /* ---------- hints ---------- */
    function drawHint() {
      const st = steps[idx]; dockEl.querySelectorAll('.ctl.ping').forEach((n) => { if (!st || !st.hint || st.hint.dock !== n.dataset.id || doneT >= 0) n.classList.remove('ping'); }); if (!st || !st.hint || doneT >= 0 || viewingOld || down || window.__lab.quiet) return; const wait = touched ? 5 : 1.1; if (stepT < wait) return; const h = val(st.hint); if (!h) return;
      if (h.dock) { const c = R.controls.find((n) => n.id === h.dock); if (c && !c.el.hidden) { c.el.dataset.id = h.dock; c.el.classList.add('ping'); } return; }
      const e = api.get(h.tap || h.drag); if (!e || !can(e)) return; const b = box(e), x = e.id === 'lens' || !e.grab ? b.x + b.w / 2 : e.x + e.grab[0], y = e.id === 'lens' || !e.grab ? b.y + b.h / 2 : e.y + e.grab[1], u = ((stepT - wait) % 2.4) / 2.4;
      if (h.drag) { let to = h.to; if (typeof to === 'function') to = to(S); if (typeof to === 'string') { const d = dropsOf(e).find((n) => n.id === to); to = d && { x: val(d.x, d) + (x - e.x), y: val(d.y, d) + (y - e.y) }; } if (!to) return; const m = calm ? 1 : A.smooth((u - 0.15) / 0.6), a = calm ? 1 : Math.min(1, u * 8, (1 - u) * 7); g.save(); g.globalAlpha = a * 0.8; g.strokeStyle = A.C.blue; g.lineWidth = 3; g.setLineDash([2, 9]); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(to.x, to.y); g.stroke(); g.setLineDash([]); g.globalAlpha = a; A.hand(g, A.lerp(x, to.x, m), A.lerp(y, to.y, m), m > 0 && m < 1 ? 1 : 0); g.restore(); }
      else { const pr = u > 0.35 && u < 0.6 ? 1 : 0; g.save(); if (u > 0.4) { const v = (u - 0.4) / 0.6; g.strokeStyle = A.alpha(A.C.blue, 1 - v); g.lineWidth = 3; g.beginPath(); g.arc(x, y, 8 + v * 26, 0, TAU); g.stroke(); } A.hand(g, x + 2, y + (pr ? 1 : 5), pr); g.restore(); }
    }
    function drawTargets() { const e = R.held && down && down.moved ? R.held : R.focus && R.focus._sel ? R.focus : null; if (!e) return; const near = R.held ? nearest(e) : null; dropsOf(e).forEach((d) => { const on = near === d || e._sel === d.id, x = val(d.x, d) + (d.cx || 0), y = val(d.y, d) + (d.cy || 0), r = d.ring || 40; g.save(); g.strokeStyle = on ? A.C.blue : A.alpha(A.C.blue, 0.65); g.lineWidth = on ? 4 : 2.5; g.setLineDash(on ? [] : [7, 6]); g.lineDashOffset = -R.t * 16; g.fillStyle = A.alpha(A.C.blue, on ? 0.16 : 0.07); g.beginPath(); A.ell(g, x, y, r, r * (d.flat || 0.3)); g.fill(); g.stroke(); g.restore(); if (d.label && on) A.tag(g, d.label, x, y + r * (d.flat || 0.3) + 20, { size: 15, weight: 600 }); }); }
    function drawNames() { const e = R.held || R.hover || (R.focus && R.focus); if (!e || e.hideTag || !e.label || !isOn(e)) return; if (R.held && down && down.moved) return; const b = box(e); A.tag(g, val(e.label), b.x + b.w / 2, Math.max(view.y0 + 92 / view.s, b.y - 18), { size: 15, weight: 600 }); }

    /* ---------- loop ---------- */
    function tick(dt) {
      R.t += dt; for (const t of R.tweens.slice()) { t.t += dt; const u = Math.min(1, t.t / t.d); t.fn(t.ease(u), u); if (u >= 1) { R.tweens = R.tweens.filter((x) => x !== t); if (t.done) t.done(); } } for (const t of R.timers.slice()) { t.t -= dt; if (t.t <= 0) { R.timers = R.timers.filter((x) => x !== t); t.fn(); } }
      for (const e of R.ents) { const h = R.held === e && down && down.moved; e.lift += ((h ? 1 : 0) - e.lift) * Math.min(1, dt * 14); e._vx = (e._vx || 0) * Math.pow(0.02, dt); e.tilt += (A.clamp((e._vx || 0) * 0.02, -0.22, 0.22) - e.tilt) * Math.min(1, dt * 12); if (e.update) e.update(dt, e, S); }
      if (hooks.update) hooks.update(dt, S); stepFx(dt); if (R.lens) R.lens.update(dt); runSteps(dt);
    }
    function render() {
      drawBg(); g.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.ox, dpr * view.oy); if (hooks.draw) hooks.draw(g, S); const top = R.held && !R.held.keepZ ? R.held : null;
      for (const e of R.ents) if (e !== top && e.draw && isOn(e)) { g.save(); e.draw(g, e, S); g.restore(); } drawTargets(); if (top && isOn(top) && top.draw) { g.save(); top.draw(g, top, S); g.restore(); } drawFx(); if (hooks.over) hooks.over(g, S); if (R.lens) R.lens.draw(); drawNames(); drawHint();
      for (const e of R.ents) if (e._b) { const on = can(e); if (e._b.hidden === on) e._b.hidden = !on; if (on) { const b = box(e), p = toScreen(b.x, b.y), k = [p.x | 0, p.y | 0, (b.w * view.s) | 0, (b.h * view.s) | 0].join(); if (k !== e._k) { e._k = k; e._b.style.cssText = `transform:translate(${p.x}px,${p.y}px);width:${b.w * view.s}px;height:${b.h * view.s}px`; } const lb = val(e.label); if (lb !== e._lb) { e._lb = lb; e._b.setAttribute('aria-label', lb || e.id); } } }
    }
    let last = 0, gt = 0;
    function frame(ts) { if (dead) return; const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016); last = ts; layout(dt); tick(dt); render(); gt += dt; if (gt > 0.09) { gt = 0; syncControls(); if (nbOpen || narrow()) for (const w of R.widgets) if (w.dirty) { w.dirty = false; w.render(); } } if (!dead) raf = requestAnimationFrame(frame); }
    layout(0); fresh(); if (narrow()) nb.hidden = false; window.addEventListener('resize', () => { nb.hidden = !nbOpen && !narrow(); }, { signal: off.signal });
    raf = requestAnimationFrame(frame);
  }

})();
