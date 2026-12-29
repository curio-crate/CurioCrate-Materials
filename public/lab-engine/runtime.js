/* eslint-disable */
/* Runs one lab inside the sandboxed frame. Visual labs: turns a LabSpec (src/lib/lab-studio/spec.ts) into bench objects,
   controls, steps and questions for Pondera.lab, with every number coming from LabSim. Code labs: runs the designer's own
   script. Talks to the page only through postMessage. */
(function () {
  'use strict';
  const A = window.Art, K = window.Kit, P = window.Pondera, L = window.LabSim, esc = P.esc;
  const send = (m) => parent.postMessage(Object.assign({ cc: 'lab' }, m), '*');
  const byId = (c, id) => (Array.isArray(c) ? c.find((x) => x.id === id) : c[id]);
  const NOT = 'Not modelled';
  let cur = null, selected = null, run = null, look = '';

  addEventListener('error', (e) => send({ type: 'error', message: String(e.message || 'The lab stopped with an error.') }));
  addEventListener('unhandledrejection', (e) => send({ type: 'error', message: String((e.reason && e.reason.message) || e.reason || 'The lab stopped with an error.') }));
  P.hooks.step = (id, index, total) => send({ type: 'step', id: String(id || ''), index, total });
  P.hooks.finish = (result) => send({ type: 'finished', result });

  addEventListener('message', (e) => {
    const m = e.data; if (e.source !== parent || !m || m.cc !== 'lab') return;
    if (m.type === 'load') load(m.spec, m.mode, m.theme);
    else if (m.type === 'select') selected = m.id;
    else if (m.type === 'command') { const l = window.__lab; if (!l) return; if (m.name === 'reset') l.reset(); else if (m.name === 'skip') l.api.goto(l.api.stepIndex() + 1); else if (run) run.pause(m.name === 'pause'); else if (l.api.clock) l.api.clock.set(m.name === 'play'); }
  });

  function problem(text) { P.stop(); const a = document.getElementById('app'); a.className = ''; a.innerHTML = `<p class="problem">${esc(text)}</p>`; send({ type: 'error', message: text }); }
  function load(spec, mode, theme) {
    const key = JSON.stringify([spec, mode, theme]); if (key === cur) return; // our own drag coming back from the editor
    cur = key; run = null; window.__lab = undefined; look = 'cc' + (theme === 'dark' ? ' dark' : '') + (mode === 'edit' ? ' editing' : '');
    try {
      if (spec.mode === 'code') { code(spec); return; }
      visual(spec, mode, theme); send({ type: 'loaded' });
    } catch (err) { problem('This lab could not start. ' + ((err && err.message) || err)); }
  }

  function code(spec) {
    P.stop(); document.getElementById('app').innerHTML = ''; const old = document.getElementById('designer'); if (old) old.remove();
    const s = document.createElement('script'); s.id = 'designer'; s.textContent = '(function(){' + (spec.code || '') + '\n})();\n//# sourceURL=lab.js'; document.body.appendChild(s);
    if (document.getElementById('app').childElementCount) send({ type: 'loaded' }); else problem('The code has to call Pondera.lab({ ... }) to show a lab.');
  }

  /* ---------- visual labs ---------- */
  const RIDE = ['thermometer', 'ph_meter', 'conductivity_meter', 'balloon'], FIXED = ['salt_bridge', 'voltmeter', 'power_supply', 'burette', 'filter_funnel', 'stopwatch'];
  const SWITCH = ['hot_plate', 'burner', 'spirit_burner', 'ice_bath', 'water_bath', 'stirrer', 'power_supply'], TOOL = ['dropper', 'syringe'];
  const unitOf = (o) => (byId(L.APPARATUS, o.kind) || {}).measures;
  const cmp = (v, c) => (c.op === '<' ? v < c.value : c.op === '<=' ? v <= c.value : c.op === '>' ? v > c.value : c.op === '>=' ? v >= c.value : Math.abs(v - c.value) <= (c.tol === undefined ? Math.max(1e-9, Math.abs(c.value) * 0.02) : c.tol));
  const clean = (v) => (v === 0 ? '0' : Math.abs(v) >= 1000 || Math.abs(v) < 0.001 ? Number(v.toPrecision(3)).toString() : String(+v.toPrecision(4)));

  function visual(spec, mode, theme) {
    const edit = mode === 'edit', custom = new Map(spec.species.map((s) => [s.id, s])), info = (sp) => byId(L.SPECIES, sp) || custom.get(sp);
    const pics = new Map(); spec.annotations.forEach((n) => { if (n.image) { const i = new Image(); i.src = n.image; pics.set(n.id, i); } });
    const ends = spec.questions.filter((q) => !q.step || !spec.steps.some((s) => s.id === q.step));

    function setup(api) {
      let sim = null; try { sim = L.createSim(spec); } catch (err) { if (!edit) throw err; }
      const S = { get t() { return sim ? sim.time : 0; } }, objs = new Map(), moved = {}, answered = new Set(), said = new Set(), graphs = [], tables = {};
      let paused = false, extra = 1, clock = null, stepAt = 0, nextFor = null, acc = 0, slow = 0, sentIssues = '';
      const find = (id) => objs.get(id), read = (id) => { try { return sim.read(id); } catch (_) { return { ok: false, reason: 'No reading.' }; } };
      const rate = () => (clock ? clock.rate : paused ? 0 : spec.ambient.speed) * extra;
      run = { pause: (on) => { paused = on; if (clock) clock.set(!on); } };

      /* ---- objects ---- */
      const pourOf = (o) => { const v = Number(o.cfg('pour')); return v > 0 ? v : 10; };
      function give(from, to, amount) {
        const r = sim.transfer(from, to, amount); if (r.moved > 0) moved[from + '>' + to] = (moved[from + '>' + to] || 0) + r.moved;
        if (!r.ok && r.reason) api.say(r.reason, 'warn'); return r;
      }
      function pour(e, o, t) { // tilt over the rim, let it run, go back
        const amount = pourOf(o);
        if (TOOL.includes(o.kind)) { const v = sim.vessel(o.id), empty = !v || v.volumeMl < 1e-6; e.moveTo(t.x, t.y - K.top(t) * 0.45, 0.2, () => { if (empty) give(t.id, o.id, amount); else give(o.id, t.id, amount); api.after(0.35, () => e.goHome()); }); return; }
        const dir = e.hx <= t.x ? 1 : -1, h = K.top(o), a = 1.35, x = t.x - dir * (Math.sin(a) * h / 2 - 2), y = Math.max(h * 0.2 + 40, t.y - K.top(t) - 12 + Math.cos(a) * h / 2 + h / 2);
        e.moveTo(x, y, 0.25, () => { api.tween(0.25, (u) => (o.tilt = dir * a * u), { done: () => {
          const v = sim.vessel(o.id), color = (v && (v.volumeMl > 0.001 ? v.color : v.solids[0] && v.solids[0].color)) || A.C.water; let n = 5, left = amount;
          const bit = () => { const r = give(o.id, t.id, Math.min(left, amount / 5)); left -= amount / 5; if (r.moved > 0) for (let i = 0; i < 3; i++) api.fx.drop({ x: t.x + (i - 1) * 3, y: t.y - K.top(t) - 6 - i * 5, to: t.y - K.top(t) * 0.35, color, r: 3.5 }); if (--n > 0 && r.ok) api.after(0.09, bit); else api.after(0.2, () => api.tween(0.2, (u) => (o.tilt = dir * a * (1 - u)), { done: () => e.goHome() })); }; bit(); } }); });
      }
      const canHold = (o) => !!(byId(L.APPARATUS, o.kind) || {}).holds || !!(sim && sim.vessel(o.id));
      function attach(o, t, e) {
        const r = sim.attach(o.id, t.id); if (!r.ok) { api.say(r.reason || 'That does not fit there.', 'warn'); e.goHome(); return; }
        if (RIDE.includes(o.kind)) { o.dx = o.kind === 'balloon' ? 0 : 12; o.dy = o.kind === 'balloon' ? -K.top(t) + 6 : -8; } else e.goHome();
      }
      function place(o, st, e) { // stand a container on a balance, heater or stirrer
        const was = o.on && find(o.on); if (was && was !== st) sim.attach(was.id, null);
        const r = sim.attach(st.id, o.id); if (!r.ok) { api.say(r.reason || 'That does not fit there.', 'warn'); e.goHome(); return; }
        o.on = st.id; e.hx = st.x; e.hy = st.y - K.stand(st); e.goHome(0.1);
      }
      function dropsFor(o) {
        const out = []; if (!sim) return out;
        for (const t of objs.values()) {
          if (t === o || t.hidden) continue; const st = K.stand(t);
          if (o.holds && !TOOL.includes(o.kind) && st !== null && o.on !== t.id && !(o.on === undefined && sim.target(t.id) === o.id)) out.push({ id: t.id, x: t.x, y: t.y - st, r: 90, cy: 0, ring: 56, label: 'Put it on ' + t.label, on: (e) => place(o, t, e) });
          else if (o.holds && t.holds) out.push({ id: t.id, x: t.x, y: t.y - K.top(t) * 0.75, r: 115, cy: -K.top(t) * 0.25, ring: Math.max(30, K.rim(t) + 8), label: (TOOL.includes(o.kind) ? '' : 'Add to ') + t.label, on: (e) => pour(e, o, t) });
          else if (!o.holds && o.info.needsTarget && t.holds) out.push({ id: t.id, x: t.x, y: t.y - 8, r: 120, cy: -K.top(t) + 8, ring: Math.max(30, K.rim(t) + 8), label: 'Put it in ' + t.label, on: (e) => attach(o, t, e) });
        }
        return out;
      }
      function tapFor(o) {
        if (!sim) return null; const i = o.info;
        if (o.kind === 'burette') return () => { const t = sim.target(o.id); if (t) give(o.id, t, pourOf(o)); };
        if (SWITCH.includes(o.kind)) return () => { const on = o.cfg('on') !== true; sim.setConfig(o.id, 'on', on); api.say(o.label + (on ? ' is on.' : ' is off.')); };
        if (o.kind === 'bomb_calorimeter') return () => { sim.setConfig(o.id, 'ignite', true); api.say('Ignited.'); };
        if (i.sealable) return () => { const v = sim.vessel(o.id), r = sim.seal(o.id, !(v && v.closed)); api.say(r.ok ? o.label + (v && v.closed ? ' is open.' : ' is closed.') : r.reason || 'It has no stopper.', r.ok ? '' : 'warn'); };
        if (i.measures) return () => { const r = read(o.id); api.say(r.ok ? `${o.label}: ${r.text}${r.unit ? ' ' + r.unit : ''}` : `${NOT}: ${r.reason}`, r.ok ? '' : 'warn'); };
        return null;
      }
      for (const def of spec.objects) {
        const i = byId(L.APPARATUS, def.kind) || { config: [], size: { w: 80, h: 80 } };
        const o = { id: def.id, kind: def.kind, label: def.label || i.name || def.kind, def, info: i, x: def.x, y: def.y, s: def.scale, tilt: 0, v: null, hidden: !!def.hidden && !edit, cfg: (k) => { const v = sim ? sim.config(def.id, k) : def.config[k]; return v === undefined ? L.configDefault(def.kind, k) : v; } };
        if (sim) o.v = sim.vessel(o.id); objs.set(o.id, o);
      }
      for (const o of objs.values()) {
        o.holds = canHold(o) && !['bomb_calorimeter', 'spirit_burner', 'balloon', 'gas_tube'].includes(o.kind);
        const host = o.def.target && find(o.def.target); if (host && RIDE.includes(o.kind) && Math.abs(o.x - host.x) < 150) { o.dx = o.x - host.x; o.dy = o.y - host.y; }
        const solid = (o.v && o.v.solids[0]) || null, B = api.bubbles(), stand = K.stand(o) !== null;
        const env = { find, info, hide: null, start: solid ? solid.g : 1 };
        const draw = (g) => { env.t = env.gt = S.t % 1e5; env.t = performance.now() / 1000; env.hide = null; env.behindLiquid = null; env.level = 0; env.read = sim && o.info.measures ? read(o.id) : null; env.bubbles = B; const tg = sim ? sim.target(o.id) : o.def.target; env.attached = !!tg; env.host = tg ? find(tg) : null; env.glow = o.cfg('on') === true; env.gmax = env.read && env.read.ok ? Math.max(4, Math.ceil(env.read.value * 1.3)) : 4; K.draw(g, o, env); if (edit && selected === o.id) outline(g, o); };
        const tap = edit ? () => pick(o.id) : tapFor(o), drag = edit || (!!sim && o.def.movable && !stand && !FIXED.includes(o.kind) && (o.holds || !!o.info.needsTarget));
        const ent = { id: o.id, label: () => o.label, x: o.x, y: o.y, z: (stand ? 10 : o.holds ? 20 : 30) + o.y / 1000, box: () => K.box(o), visible: () => !o.hidden, draw, hideTag: true,
          update: (dt, e) => {
            if (!edit) { const h = sim && o.dx !== undefined && api.held() !== e ? find(sim.target(o.id)) : null; if (h) { e.x = e.hx = h.x + o.dx; e.y = e.hy = h.y + o.dy; } }
            o.x = e.x; o.y = e.y; if (!sim) return; o.v = sim.vessel(o.id); const v = o.v, w = K.rim(o) * 0.7;
            if (v && v.volumeMl > 0) { let lv = 0.5; try { lv = K.levelOf(o.kind, v.volumeMl / v.capacityMl); } catch (_) {} B.update(dt, { rate: (v.boiling ? 30 : 0) + v.bubbling * 45, x0: o.x - w, x1: o.x + w, y0: o.y - 8, y1: o.y - K.top(o) * lv, size: 2.6 * o.s }); if (v.boiling && Math.random() < dt * 5) api.fx.puff(o.x, o.y - K.top(o), {}); } else B.clear();
          } };
        if (tap) ent.tap = tap;
        if (drag) { ent.drag = true; if (edit) { ent.bounds = [0, 0, P.W, P.H]; ent.start = () => pick(o.id); ent.end = (e) => dropped(o.def, e.x, e.y); } else ent.drops = () => dropsFor(o); }
        o.e = api.add(ent);
        if (o.kind === 'ice_bath' || o.kind === 'water_bath') api.add({ id: o.id + ' front', x: 0, y: 0, z: 26, draw: (g) => { if (sim ? sim.target(o.id) : o.def.target) K.front(g, o, env); } });
        if (!edit && sim && o.kind === 'burette') { const add = (key, small) => api.dock.button({ id: o.id + '-' + key, primary: !small, label: () => `Add ${clean(Number(o.cfg(key)))} mL`, enabled: () => !!sim.target(o.id), on: () => give(o.id, sim.target(o.id), Number(o.cfg(key))) }); add('drop', true); add('pour'); }
      }
      // A container that starts on a heater or balance knows it
      if (sim) for (const o of objs.values()) if (K.stand(o) !== null) { const t = find(sim.target(o.id)); if (t && Math.abs(t.x - o.x) < 90) t.on = o.id; }
      function pick(id) { selected = id; send({ type: 'select', id }); }
      function dropped(def, x, y) { x = Math.round(A.clamp(x, 0, P.W)); y = Math.round(A.clamp(y, 0, P.H)); def.x = x; def.y = y; cur = JSON.stringify([spec, mode, theme]); send({ type: 'move', id: def.id, x, y }); }
      function outline(g, o) { const b = K.box(o); g.strokeStyle = '#1670d4'; g.lineWidth = 3; g.setLineDash([8, 5]); A.rr(g, o.x + b.x - 8, o.y + b.y - 8, b.w + 16, b.h + 16, 12); g.stroke(); g.setLineDash([]); }

      /* ---- annotations ---- */
      const stepIx = (id) => spec.steps.findIndex((s) => s.id === id);
      const shows = (n) => { if (edit) return true; const i = api.stepIndex(); return (!n.from || i >= stepIx(n.from)) && (!n.until || i <= stepIx(n.until)); };
      const noteBox = (n) => (n.kind === 'image' ? { x: 0, y: 0, w: n.w || 200, h: picH(n) } : { x: -Math.max(40, n.text.length * 4.2), y: -16, w: Math.max(80, n.text.length * 8.4), h: 32 });
      const picH = (n) => { const p = pics.get(n.id); return p && p.naturalWidth ? ((n.w || 200) * p.naturalHeight) / p.naturalWidth : 120; };
      if (edit) for (const n of spec.annotations) api.add({ id: n.id, label: n.text || n.kind, x: n.x, y: n.y, z: 60, hideTag: true, box: () => noteBox(n), drag: true, bounds: [0, 0, P.W, P.H], tap: () => pick(n.id), start: () => pick(n.id), update: (dt, e) => { n.x = e.x; n.y = e.y; }, end: (e) => dropped(n, e.x, e.y), draw: () => {} });
      function drawNote(g, n) {
        if (n.kind === 'image') { const p = pics.get(n.id); if (p && p.complete && p.naturalWidth) g.drawImage(p, n.x, n.y, n.w || 200, picH(n)); }
        if (n.kind === 'arrow' && n.x2 !== undefined && n.y2 !== undefined) { const a = Math.atan2(n.y2 - n.y, n.x2 - n.x); g.strokeStyle = g.fillStyle = '#1670d4'; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(n.x, n.y); g.lineTo(n.x2 - Math.cos(a) * 9, n.y2 - Math.sin(a) * 9); g.stroke(); g.beginPath(); g.moveTo(n.x2, n.y2); g.lineTo(n.x2 - Math.cos(a - 0.45) * 17, n.y2 - Math.sin(a - 0.45) * 17); g.lineTo(n.x2 - Math.cos(a + 0.45) * 17, n.y2 - Math.sin(a + 0.45) * 17); g.fill(); }
        if (n.text && n.kind !== 'image') A.tag(g, n.text, n.x, n.y, { size: n.kind === 'callout' ? 16 : 14.5, weight: 600 });
        if (edit && selected === n.id) { const b = noteBox(n); g.strokeStyle = '#1670d4'; g.lineWidth = 3; g.setLineDash([8, 5]); g.strokeRect(n.x + b.x - 6, n.y + b.y - 6, b.w + 12, b.h + 12); g.setLineDash([]); }
      }
      const over = (g) => {
        for (const o of objs.values()) if (!o.hidden) { const t = sim ? sim.target(o.id) : o.def.target; if (t) K.wires(g, Object.assign({}, o, { target: t }), find); }
        for (const o of objs.values()) if (!o.hidden && !RIDE.includes(o.kind) && !(o.kind === 'burette' && (sim ? sim.target(o.id) : o.def.target)) && o.on === undefined && o.y > 200) A.text(g, o.label, o.x, o.y + 17, { size: 13, weight: 600, halo: true });
        for (const n of spec.annotations) if (shows(n)) { g.save(); drawNote(g, n); g.restore(); }
      };
      if (edit) return { state: S, steps: [], over };

      /* ---- quantities, controls, notebook ---- */
      const value = (q) => (q.q === 'time' ? { ok: true, value: sim.time, unit: 's', text: sim.time.toFixed(sim.time < 100 ? 1 : 0) } : q.q === 'instrument' ? read(q.id) : { ok: true, value: Number(sim.param(q.id)), unit: (spec.params.find((p) => p.id === q.id) || {}).unit || '', text: clean(Number(sim.param(q.id))) });
      const unitQ = (q) => { if (q.q === 'time') return 's'; if (q.q === 'param') return (spec.params.find((p) => p.id === q.id) || {}).unit || ''; const r = read(q.id); return r.ok ? r.unit : (find(q.id) && (unitOf(find(q.id)) || {}).unit) || ''; };
      const nameQ = (q) => (q.q === 'time' ? 'Time' : q.q === 'param' ? (spec.params.find((p) => p.id === q.id) || {}).label : (find(q.id) || {}).label) || '';
      const turns = (p, v) => { if (p.bind.to === 'clock') extra = Math.max(0, Number(v)); else sim.setParam(p.id, v); };
      for (const p of spec.params) {
        if (p.bind.to === 'clock') extra = Math.max(0, Number(p.value));
        const base = { id: p.id, label: p.label, from: p.from };
        if (p.kind === 'toggle') api.dock.toggle(Object.assign(base, { value: !!p.value, on: (v) => turns(p, v) }));
        else if (p.kind === 'choice') api.dock.choice(Object.assign(base, { value: String(p.value), options: (p.options || []).map((x) => ({ id: String(x.value), label: x.label })), on: (v) => turns(p, Number(v)) }));
        else { const lo = p.min === undefined ? 0 : p.min, hi = p.max === undefined ? 100 : p.max; api.dock.slider(Object.assign(base, { min: lo, max: hi, step: p.step || (hi - lo) / 100, value: Number(p.value), fmt: (v) => clean(v) + (p.unit ? ' ' + p.unit : ''), on: (v) => turns(p, v) })); }
      }
      const timed = spec.displays.some((d) => d.kind === 'graph' && d.x.q === 'time') || spec.steps.some((s) => s.done.when === 'time') || spec.objects.some((o) => SWITCH.includes(o.kind) || o.kind === 'stopwatch') || spec.reactions.some((r) => r.type === 'kinetic') || spec.libraryReactions.some((r) => (byId(L.REACTIONS, r) || {}).type === 'kinetic');
      if (timed) { const b = spec.ambient.speed; clock = api.dock.clock({ speeds: [b, +(b * 5).toPrecision(3)], value: b, fmt: () => { const t = sim.time; return t < 60 ? t.toFixed(1) + ' s' : Math.floor(t / 60) + ' min ' + Math.floor(t % 60) + ' s'; } }); }
      for (const d of spec.displays) {
        if (d.kind === 'table') {
          const w = api.table({ id: d.id, title: d.title, cols: d.cols.map((c, i) => ({ key: 'c' + i, label: c.label || nameQ(c.of), unit: unitQ(c.of) })) }); tables[d.id] = () => w.rows.length;
          api.dock.button({ id: d.id, label: 'Record in ' + d.title, on: () => { const row = {}; d.cols.forEach((c, i) => { const r = value(c.of); row['c' + i] = r.ok ? r.text : NOT; }); w.add(row); } });
        } else {
          const w = api.graph({ title: d.title, x: { label: d.xLabel || nameQ(d.x), unit: unitQ(d.x) }, y: { label: d.yLabel || (d.y.length === 1 ? d.y[0].label || nameQ(d.y[0].of) : 'Value'), unit: unitQ(d.y[0].of) }, series: d.y.map((y, i) => ({ id: 's' + i, label: y.label || nameQ(y.of), mode: d.live ? 'line' : 'both' })) });
          const data = d.y.map(() => []); let n = 0;
          const point = () => { const x = value(d.x); if (!x.ok) return; d.y.forEach((y, i) => { const r = value(y.of), a = data[i], last = a[a.length - 1]; if (!r.ok || (d.live && last && last[0] === x.value && last[1] === r.value)) return; a.push([x.value, r.value]); if (a.length > 600) data[i] = a.filter((_, k) => k % 2 === 0); w.set('s' + i, data[i]); w.dirty = true; }); n++; };
          tables[d.id] = () => n; if (d.live) graphs.push(point); else api.dock.button({ id: d.id, label: 'Plot a point on ' + d.title, on: () => { point(); api.openNotebook(); } });
        }
      }
      const meters = spec.objects.filter((o) => unitOf(o) && !o.hidden); let list = null;
      if (meters.length) list = api.html({ title: 'Readings', render: () => meters.map((o) => { const r = read(o.id), nm = esc(find(o.id).label); return r.ok ? `<div class="rd"><span>${nm}</span><b>${esc(r.text)} ${esc(r.unit)}</b></div>` : `<div class="rd no"><span>${nm}</span><b>${NOT}</b><small>${esc(r.reason)}</small></div>`; }).join('') });

      /* ---- questions and steps ---- */
      const truth = (q) => (typeof q.answer === 'number' ? { ok: true, value: q.answer, text: clean(q.answer) } : read(q.answer.instrument));
      const card = (q) => q.kind === 'choice'
        ? { id: q.id, q: esc(q.ask), hint: q.hint && esc(q.hint), options: q.options.map((o) => ({ t: esc(o.text), ok: o.ok, why: esc(o.why) })) }
        : { id: q.id, q: esc(q.ask), hint: q.hint && esc(q.hint), why: esc(q.why), num: { unit: q.unit, answer: () => { const r = truth(q); return r.ok ? r.text + (q.unit ? ' ' + q.unit : '') : NOT; }, check: (v) => { const r = truth(q); return r.ok ? Math.abs(v - r.value) <= Math.max(Math.abs(r.value) * q.tolPct / 100, 1e-9) : `${NOT}, so this can't be checked: ${r.reason}`; } } };
      const queue = []; let asking = false;
      const askNext = () => { const q = queue.shift(); if (!q) { asking = false; return; } asking = true; api.ask(card(q), () => { answered.add(q.id); askNext(); }); };
      const begin = (s) => { stepAt = sim.time; queue.push(...spec.questions.filter((q) => q.step === s.id && !answered.has(q.id))); if (!asking) askNext(); };
      const met = (s) => { const c = s.done;
        switch (c.when) {
          case 'next': return nextFor === s.id;
          case 'transferred': { const m = moved[c.from + '>' + c.to] || 0; return m > 0 && m >= c.atLeast * 0.999; }
          case 'reading': { const r = read(c.id); return r.ok && cmp(r.value, c); }
          case 'param': return cmp(Number(sim.param(c.id)), c);
          case 'time': return sim.time - stepAt >= c.atLeast;
          case 'rows': return !!tables[c.id] && tables[c.id]() >= c.atLeast;
          case 'answered': return answered.has(c.id);
        } return false; };
      const steps = spec.steps.map((s) => {
        const c = s.done, pt = s.point; let hint;
        if (pt && pt.param) hint = { dock: pt.param }; else if (pt && pt.object) hint = pt.to ? { drag: pt.object, to: pt.to } : { tap: pt.object }; else if (c.when === 'transferred') hint = { drag: c.from, to: c.to }; else if (c.when === 'param' || c.when === 'rows') hint = { dock: c.id };
        return { id: s.id, say: esc(s.say), note: s.note && esc(s.note), warn: s.safety && esc(s.safety), tip: s.hint && esc(s.hint), hint, done: () => met(s), enter: () => begin(s), next: c.when === 'next' ? () => (nextFor = s.id) : undefined,
          auto: c.when === 'transferred' ? () => { const o = find(c.from); if (o) give(c.from, c.to, c.atLeast || pourOf(o)); } : undefined };
      });
      if (steps.length) api.after(0.05, () => begin(spec.steps[0]));

      function update(dt) {
        const r = rate(); if (r > 0) sim.step(dt * r); acc += dt; slow += dt; if (acc < 0.25) return; acc = 0;
        graphs.forEach((f) => f()); if (list) list.dirty = true;
        if (mode === 'preview') { const values = {}; meters.slice(0, 60).forEach((o) => (values[o.id] = read(o.id))); send({ type: 'readings', t: sim.time, values }); }
        if (slow < 0.8) return; slow = 0; const is = sim.issues(), k = JSON.stringify(is); if (k === sentIssues) return; sentIssues = k; send({ type: 'limit', issues: is.slice(0, 60) });
        const top = is.find((i) => i.level !== 'info' && !said.has(i.code)); if (top) { said.add(top.code); api.say(top.message, 'warn'); }
      }
      return { state: S, steps, check: ends.map(card), update, over };
    }

    const notes = spec.safety.notices.map((n) => esc(n.text)), ppe = spec.safety.ppe.map(esc), safety = [ppe.length ? 'Wear: ' + ppe.join(', ') + '.' : '', ...notes].filter(Boolean).join(' ');
    let limits = []; try { limits = L.limitsOf(spec); } catch (_) {}
    P.lab({ id: 'lab', title: spec.title, look, big: esc(spec.bigIdea || spec.summary), goals: spec.goals.map(esc), safety: safety || undefined, model: [...spec.assumptions, ...limits].map(esc), standards: spec.standards.map((s) => s.code).join(', '), takeaway: esc(spec.takeaway), finishPanel: !edit && spec.steps.length > 0, setup });
    if (!spec.goals.length) { const h = document.querySelector('.guide h3'); if (h) { h.nextElementSibling.remove(); h.remove(); } }
  }
  // Only once the page is fully parsed: before that Pondera.lab would wait, and a lab would look like it never started
  const ready = () => send({ type: 'ready' });
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', ready); else ready();
})();
