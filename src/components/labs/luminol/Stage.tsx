"use client";

/*
 * The Luminol bench, played in 2D. Every picture here was rendered ahead of time from the 3D bench
 * (scripts/labs/render-luminol.mjs), so it looks 3D but a Chromebook only has to move images around: no WebGL.
 *
 * - A camera glides between framings of one big render (CSS transform, eased), and drifts slowly while idle.
 * - The back wall is its own layer and moves less than the bench, so the room has depth (parallax).
 * - Things that change (beakers, liquid, sleeve, pipettes, the kit lid, goggles, gloves, coat) are separate sprites,
 *   rendered from the same camera, and are animated with the Web Animations API when the person acts.
 * - Labels are real HTML text in screen space, so they stay big and sharp at any zoom.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Spot, View } from "./case";
import data from "./stage-data.json";
import st from "./stage.module.css";

const WW = data.width;
const WH = data.height;
const A = data.anchors as unknown as Record<string, [number, number]>;
const SP = data.sprites as Record<string, { file: string; x: number; y: number; w: number; h: number }>;
const src = (f: string) => `/labs/luminol/${f}`;

export type Scene = {
  lidOpen: boolean;
  worn: { goggles: boolean; coat: boolean; gloves: boolean };
  sleeve: "C" | "T" | null;
  dark: boolean;
  /** 0..1 while eyes adjust in the dark (the room slowly becomes a little more visible). */
  adjust: number;
  fillC: number;
  fillT: number;
  /** Brightness on the 0-5 strip, for the glow leaking from the sleeve. */
  glowC: number;
  glowT: number;
  drawn: number[];
};
export type StageEvent = { spot: Spot; task: string; n: number; into: "C" | "T"; /** the well goes straight into the beaker */ full?: boolean };
export type Target = { spot: Spot; label: string; well?: number } | null;

/** Framings of the bench: centre (world px) and zoom. */
const VIEWS: Record<View, { x: number; y: number; z: number }> = {
  bench: { x: 1280, y: 720, z: 1 },
  kit: { x: 720, y: 520, z: 1.5 },
  dressing: { x: 560, y: 790, z: 1.6 },
  beakerC: { x: 1560, y: 690, z: 1.55 },
  beakerT: { x: 1560, y: 690, z: 1.55 },
  reagents: { x: 1560, y: 640, z: 1.9 },
  plate: { x: 1560, y: 820, z: 1.95 },
  sleeveC: { x: 1060, y: 690, z: 2.15 },
  sleeveT: { x: 1260, y: 690, z: 2.15 },
  sink: { x: 1640, y: 620, z: 1.3 },
  switch: { x: 1980, y: 360, z: 1.45 },
};

/** Where each spot is, and how big its tap area is (world px). */
function spotAt(spot: Spot, sc: Scene, well?: number): { x: number; y: number; r: number } {
  const a = (k: string, r: number) => ({ x: A[k][0], y: A[k][1], r });
  switch (spot) {
    case "lid":
      return a("lid", 230);
    case "plate":
      return well ? a(`well${well}`, 60) : a("plate", 130);
    case "sleeve":
      return sc.sleeve ? a(`sleeve${sc.sleeve}`, 120) : a("sleeve", 130);
    case "beakerC":
      return a("beakerC", 110);
    case "beakerT":
      return a("beakerT", 110);
    case "lum":
    case "carb":
    case "h2o2":
      return a(spot, 60);
    case "copper":
      return a("copper", 62);
    case "pipA":
    case "pipB":
      return a(spot, 95);
    case "sink":
      return a("sink", 190);
    case "switch":
      return a("switch", 95);
    case "goggles":
      return a("goggles", 170);
    case "gloves":
      return a("gloves", 180);
    case "coat":
      return a("coat", 170);
    case "pencil":
      return a("pencil", 90);
  }
}

/** How long the animation for an action runs (the lab ignores taps meanwhile). */
export function animMs(spot: Spot, task: string, full = false) {
  if (spot === "plate" && full) return 2000;
  if (spot === "lum" || spot === "carb" || spot === "h2o2") return 1700;
  if (spot === "sink") return task === "mixC" || task.endsWith("-mix") ? 1900 : 1700;
  if ((spot === "beakerC" || spot === "beakerT") && !task.endsWith("-add")) return 1500;
  if (spot === "copper") return task === "copper" ? 2100 : 500;
  if (spot === "plate" || spot === "beakerT") return 1200;
  if (spot === "sleeve") return 800;
  if (spot === "switch") return 700;
  if (spot === "lid") return 700;
  return 700;
}

const LIQ = { C: { k: "liquidC", glow: "glowC", beaker: "beakerC" }, T: { k: "liquidT", glow: "glowT", beaker: "beakerT" } } as const;

export function Stage(props: {
  view: View;
  scene: Scene;
  target: Target;
  event: StageEvent | null;
  /** Numbered pins on every item (the kit check), matching the numbers in the panel's list. */
  pins?: { spot: Spot; n: number; done: boolean; label: string }[];
  /** Everything else on the bench that can be tapped (a wrong tap gets Ray's warning, not silence). */
  others?: Spot[];
  onTap: (spot: Spot) => void;
  reduced: boolean;
  caption: string;
  toast: { text: string; n: number } | null;
  status: string[];
  /** Always-visible link to the kit (top-right corner). */
  kitHref?: string;
}) {
  const { view, scene, target, event, onTap, reduced, caption, toast, status } = props;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [moving, setMoving] = useState(false);
  const [settled, setSettled] = useState(false);
  const [shown, setShown] = useState(scene);
  const els = useRef<Record<string, HTMLElement | null>>({});
  const fx = useRef<HTMLDivElement>(null);
  const pipBPose = useRef<"rest" | "held">("rest");

  useLayoutEffect(() => {
    const el = box.current!;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
      // Only animate the camera once the first framing has been painted (no zoom in from nothing).
      raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => setSettled(true))));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  // Camera: the task's framing, unless the next thing to tap is outside it (then frame that thing).
  const cam = (() => {
    let v = VIEWS[view];
    if (target) {
      const p = spotAt(target.spot, scene, target.well);
      const hw = WW / v.z / 2 - 140;
      const hh = WH / v.z / 2 - 110;
      if (Math.abs(p.x - v.x) > hw || Math.abs(p.y - v.y) > hh) v = target.spot === "switch" ? VIEWS.switch : { x: p.x, y: p.y, z: Math.min(v.z, 1.4) };
    }
    const k0 = size.w / WW || 0.0001;
    const k = k0 * v.z;
    let tx = size.w / 2 - v.x * k;
    let ty = size.h / 2 - v.y * k;
    tx = Math.min(0, Math.max(size.w - WW * k, tx));
    ty = Math.min(0, Math.max(size.h - WH * k, ty));
    return { k, tx, ty, v };
  })();
  const camKey = `${Math.round(cam.k * 1000)}:${Math.round(cam.tx)}:${Math.round(cam.ty)}`;
  const lastCam = useRef(camKey);
  useEffect(() => {
    if (lastCam.current === camKey) return;
    lastCam.current = camKey;
    const t0 = setTimeout(() => setMoving(true), 0);
    const t1 = setTimeout(() => setMoving(false), reduced ? 50 : 1300);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
    };
  }, [camKey, reduced]);

  // Play the action, then show the new state (so liquid appears when the pour lands, not before).
  const lastEvent = useRef<number>(-1);
  useEffect(() => {
    if (!event || event.n === lastEvent.current) {
      const t = setTimeout(() => setShown(scene), 0);
      return () => clearTimeout(t);
    }
    lastEvent.current = event.n;
    const ms = reduced ? 0 : play(event, els.current, fx.current, scene, pipBPose);
    const t = setTimeout(() => setShown(scene), reduced ? 0 : Math.max(0, ms - 250));
    return () => clearTimeout(t);
  }, [event, scene, reduced]);

  const screen = useCallback((x: number, y: number) => ({ left: cam.tx + x * cam.k, top: cam.ty + y * cam.k }), [cam.tx, cam.ty, cam.k]);
  const sc = shown;
  const spriteStyle = (id: string, extra?: CSSProperties): CSSProperties => {
    const s = SP[id];
    return { left: s.x, top: s.y, width: s.w, height: s.h, ...extra };
  };
  const img = (id: string, extra?: CSSProperties, cls?: string) => (
    // eslint-disable-next-line @next/next/no-img-element -- pre-rendered sprites, positioned in world pixels
    <img key={id} ref={(e) => void (els.current[id] = e)} src={src(SP[id].file)} alt="" draggable={false} decoding="async" className={`${st.sprite} ${cls ?? ""}`} style={spriteStyle(id, extra)} />
  );
  const fill = (f: number, id: string) => {
    const s = SP[id];
    const top = Math.max(0, (1 - f) * s.h * 0.92);
    return { clipPath: `inset(${top}px 0 0 0 round 50% / ${Math.round(s.h * 0.09)}px)`, opacity: f > 0.01 ? 1 : 0 };
  };
  const placed: CSSProperties = { width: WW, height: WH, transformOrigin: "0 0" };
  const parX = (cam.v.x - WW / 2) * 0.07;
  const parY = (cam.v.y - WH / 2) * 0.05;
  const darkness = sc.dark ? 0.93 - sc.adjust * 0.09 : 0;
  const tags = target ? [{ ...target, primary: true }] : [];
  const ref = target ? spotAt(target.spot, scene, target.well) : null;

  return (
    <div className={st.stage} ref={box} data-reduced={reduced || undefined}>
      <div className={st.drift}>
        {/* The wall and bench show full frame from the first paint (the camera needs the window's size, which takes
            JavaScript, and on a slow Chromebook that's seconds), then the camera takes them over. They sit outside the
            world so each is painted once; their transform is the world's camera combined with the wall's parallax. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src(data.layers.wall)} alt="" draggable={false} fetchPriority="high" className={`${st.backdrop} ${st.wall}`} style={size.w ? { ...placed, transform: `translate3d(${cam.tx + cam.k * (parX + WW * 0.5 * (1 - 1.06))}px, ${cam.ty + cam.k * (parY + WH * 0.4 * (1 - 1.06))}px, 0) scale(${cam.k * 1.06})`, transition: settled ? undefined : "none" } : undefined} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src(data.layers.bench)} alt="" draggable={false} fetchPriority="high" className={`${st.backdrop} ${st.bench}`} style={size.w ? { ...placed, transform: `translate3d(${cam.tx}px, ${cam.ty}px, 0) scale(${cam.k})`, transition: settled ? undefined : "none" } : undefined} />
        <div className={st.world} style={{ width: WW, height: WH, transform: `translate3d(${cam.tx}px, ${cam.ty}px, 0) scale(${cam.k})`, transition: settled ? undefined : "none", opacity: size.w ? 1 : 0 }}>
          {img(sc.lidOpen ? "kitOpen" : "kitClosed")}
          {!sc.worn.coat && img("coat")}
          {!sc.sleeve && img("sleeveRest")}
          {sc.sleeve === "C" && img("sleeveC", { transformOrigin: "50% 100%" })}
          {sc.sleeve === "T" && img("sleeveT", { transformOrigin: "50% 100%" })}
          {(["C", "T"] as const).map((b) => (
            <div key={b} ref={(e) => void (els.current[`group${b}`] = e)} className={st.group}>
              {img(LIQ[b].k, fill(b === "C" ? sc.fillC : sc.fillT, LIQ[b].k), st.liquid)}
              {img(LIQ[b].beaker)}
            </div>
          ))}
          {img("copper")}
          {!sc.worn.goggles && img("goggles")}
          {!sc.worn.gloves && img("gloves")}
          {img("pipA")}
          {img("pipB")}
          {sc.drawn.map((w) => (
            <span key={w} className={st.wellEmpty} style={{ left: A[`well${w}`][0] - 24, top: A[`well${w}`][1] - 14 }} />
          ))}
          <div ref={fx} className={st.fx} />
          <div className={st.night} style={{ opacity: darkness }} />
          {/* The glow: the liquid itself lights up (above the dark), with a soft bloom round it. */}
          {(["C", "T"] as const).map((b) => {
            const lvl = b === "C" ? sc.glowC : sc.glowT;
            const [x, y] = A[`glow${b}`];
            const o = Math.min(1, lvl / 4.2);
            return (
              <span key={`g${b}`} aria-hidden="true">
                <span className={st.bloom} style={{ left: x - 170, top: y - 170, opacity: o }} />
                {img(`glow${b}`, { opacity: o, mixBlendMode: "screen", filter: "blur(1.5px) brightness(1.2)" }, st.glow)}
              </span>
            );
          })}
        </div>
        {/* dust in the lamp light */}
        <div className={st.dust} aria-hidden="true" style={{ opacity: sc.dark ? 0.15 : 0.8 }}>
          {Array.from({ length: 14 }, (_, i) => (
            <i key={i} style={{ "--i": i } as CSSProperties} />
          ))}
        </div>
      </div>
      {sc.worn.goggles && <div className={st.goggles} aria-hidden="true" />}

      {/* Tap areas and labels, in screen space so the text stays big and sharp. */}
      <div className={st.overlay} data-moving={moving || undefined}>
        {ref && target && (
          <button
            type="button"
            className={st.hot}
            style={{ ...screen(ref.x, ref.y), width: ref.r * 2 * cam.k, height: ref.r * 2 * cam.k }}
            onClick={() => onTap(target.spot)}
            aria-label={`${target.label} (tap here)`}
          >
            <span className={st.ring} />
          </button>
        )}
        {(props.others ?? [])
          .filter((o) => o !== target?.spot)
          .map((o) => {
            const p = spotAt(o, scene);
            return <button key={`o-${o}`} type="button" tabIndex={-1} aria-hidden="true" className={st.other} style={{ ...screen(p.x, p.y), width: p.r * 1.6 * cam.k, height: p.r * 1.6 * cam.k }} onClick={() => onTap(o)} />;
          })}
        {(props.pins ?? []).map((pin) => {
          const p = spotAt(pin.spot, scene);
          return (
            <button key={`pin-${pin.spot}`} type="button" className={st.pin} data-done={pin.done || undefined} style={screen(p.x, p.y - p.r * 0.35)} onClick={() => onTap(pin.spot)} aria-label={`${pin.n}. ${pin.label}${pin.done ? " (checked)" : ""}`}>
              {pin.done ? "✓" : pin.n}
            </button>
          );
        })}
        {tags.map((t) => {
          const p = spotAt(t.spot, scene, t.well);
          const pos = screen(p.x, p.y - p.r * 0.9);
          return (
            <button key={t.spot + (t.well ?? "")} type="button" tabIndex={-1} className={st.tag} data-primary={t.primary || undefined} style={pos} onClick={() => onTap(t.spot)}>
              {t.label}
            </button>
          );
        })}
      </div>

      <p className={st.caption}>{caption}</p>
      {props.kitHref && (
        <a href={props.kitHref} className={st.kitLink}>
          See the kit →
        </a>
      )}
      {status.length > 0 && (
        <ul className={st.status} aria-label="You">
          {status.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {toast && (
        <p key={toast.n} className={st.toast} role="status">
          {toast.text}
        </p>
      )}
    </div>
  );
}

// ---------- Action animations (Web Animations API) ----------

type Pose = { x: number; y: number; r?: number; s?: number; o?: number };
const tf = (p: Pose) => ({ transform: `translate(${p.x}px, ${p.y}px) rotate(${p.r ?? 0}deg) scale(${p.s ?? 1})`, opacity: p.o ?? 1 });
const center = (id: string) => ({ x: SP[id].x + SP[id].w / 2, y: SP[id].y + SP[id].h / 2 });

function animate(el: HTMLElement | null | undefined, frames: (Pose & { at: number })[], ms: number, fillMode: FillMode = "none") {
  if (!el) return;
  for (const a of el.getAnimations()) a.cancel();
  el.animate(
    frames.map((f) => ({ ...tf(f), offset: f.at })),
    { duration: ms, easing: "cubic-bezier(.45,.05,.35,1)", fill: fillMode },
  );
}

/** Pipette tip at world point (x, y): the sprite is horizontal with its tip to the right, so turn it 90°. */
function tipAt(id: string, x: number, y: number): Pose {
  const c = center(id);
  const w = SP[id].w;
  return { x: x - c.x, y: y - w * 0.48 - c.y, r: 90 };
}

function drops(fx: HTMLDivElement | null, x: number, y: number, n: number, delay: number, color = "rgba(210,240,250,0.95)") {
  if (!fx) return;
  for (let i = 0; i < n; i++) {
    const d = document.createElement("i");
    d.className = st.dropFx;
    d.style.left = `${x - 5}px`;
    d.style.top = `${y}px`;
    d.style.background = color;
    fx.appendChild(d);
    d.animate(
      [
        { transform: "translateY(0) scale(1)", opacity: 0 },
        { transform: "translateY(4px) scale(1)", opacity: 1, offset: 0.1 },
        { transform: "translateY(70px) scale(0.7)", opacity: 0 },
      ],
      { duration: 420, delay: delay + i * 170, easing: "cubic-bezier(.5,0,1,1)", fill: "both" },
    ).onfinish = () => d.remove();
  }
}

function stream(fx: HTMLDivElement | null, x: number, y0: number, y1: number, delay: number, ms: number) {
  if (!fx) return;
  const s = document.createElement("i");
  s.className = st.streamFx;
  s.style.left = `${x - 5}px`;
  s.style.top = `${y0}px`;
  s.style.height = `${y1 - y0}px`;
  fx.appendChild(s);
  s.animate(
    [
      { transform: "scaleY(0)", opacity: 0 },
      { transform: "scaleY(1)", opacity: 0.9, offset: 0.15 },
      { transform: "scaleY(1)", opacity: 0.9, offset: 0.85 },
      { transform: "scaleY(1) translateY(10px)", opacity: 0 },
    ],
    { duration: ms, delay, fill: "both" },
  ).onfinish = () => s.remove();
}

function play(e: StageEvent, els: Record<string, HTMLElement | null>, fx: HTMLDivElement | null, sc: Scene, pipBPose: { current: "rest" | "held" }) {
  const ms = animMs(e.spot, e.task);
  const beakerTop = (b: "C" | "T") => ({ x: A[`beaker${b}_top`][0], y: A[`beaker${b}_top`][1] });
  switch (e.spot) {
    case "lum":
    case "carb":
    case "h2o2": {
      const [bx, by] = A[e.spot];
      const top = beakerTop(e.into);
      const rest = { x: 0, y: 0, r: 0 };
      animate(
        els.pipA,
        [
          { ...rest, at: 0 },
          { ...tipAt("pipA", bx, by - 150), at: 0.22 },
          { ...tipAt("pipA", bx, by - 70), at: 0.34 },
          { ...tipAt("pipA", bx, by - 150), at: 0.46 },
          { ...tipAt("pipA", top.x, top.y - 90), at: 0.68 },
          { ...tipAt("pipA", top.x, top.y - 40), at: 0.82 },
          { ...rest, at: 1 },
        ],
        ms,
      );
      drops(fx, top.x, top.y - 40, 3, ms * 0.72);
      return ms;
    }
    case "sink": {
      const fillUp = e.task === "mixC" || e.task.endsWith("-mix");
      const b = e.task === "cleanC" ? "C" : e.task === "cleanup" ? null : e.into;
      const [sx, sy] = A.spout;
      if (!b) {
        stream(fx, sx, sy + 20, A.sink[1] + 10, 100, ms - 200);
        return ms;
      }
      const c = center(`beaker${b}`);
      const under = { x: sx - c.x, y: A.sink[1] - 40 - c.y };
      animate(
        els[`group${b}`],
        [
          { x: 0, y: 0, at: 0 },
          { x: under.x * 0.5, y: under.y - 80, at: 0.2 },
          { ...under, r: fillUp ? 0 : -8, at: 0.32 },
          { ...under, r: fillUp ? 0 : 8, at: 0.68 },
          { x: under.x * 0.5, y: under.y - 80, at: 0.82 },
          { x: 0, y: 0, at: 1 },
        ],
        ms,
      );
      stream(fx, sx, sy + 20, A.sink[1] - 60, ms * 0.3, ms * 0.4);
      return ms;
    }
    case "beakerC":
    case "beakerT": {
      const b = e.spot === "beakerC" ? "C" : "T";
      if (e.task.endsWith("-add")) {
        const top = beakerTop("T");
        animate(
          els.pipB,
          [
            { ...tipAt("pipB", A.plate[0], A.plate[1] - 120), at: 0 },
            { ...tipAt("pipB", top.x, top.y - 160), at: 0.45 },
            { ...tipAt("pipB", top.x, top.y - 120), at: 0.7 },
            { x: 0, y: 0, r: 0, at: 1 },
          ],
          ms,
        );
        pipBPose.current = "rest";
        drops(fx, top.x, top.y - 120, 4, ms * 0.6, "rgba(235,236,220,0.95)");
        return ms;
      }
      // to the sink and tip it out
      const [sx] = A.spout;
      const c = center(`beaker${b}`);
      const over = { x: sx - 60 - c.x, y: A.sink[1] - 70 - c.y };
      animate(
        els[`group${b}`],
        [
          { x: 0, y: 0, at: 0 },
          { x: over.x * 0.5, y: over.y - 90, at: 0.25 },
          { ...over, r: 0, at: 0.4 },
          { ...over, r: 75, at: 0.62 },
          { ...over, r: 0, at: 0.78 },
          { x: 0, y: 0, at: 1 },
        ],
        ms,
      );
      return ms;
    }
    case "plate": {
      if (!e.task.endsWith("-add")) return ms;
      const well = Number(e.task.match(/^w(\d)/)?.[1] ?? 1);
      const [wx, wy] = A[`well${well}`];
      if (e.full) {
        const top = beakerTop("T");
        animate(
          els.pipB,
          [
            { x: 0, y: 0, r: 0, at: 0 },
            { ...tipAt("pipB", wx, wy - 120), at: 0.25 },
            { ...tipAt("pipB", wx, wy - 10), at: 0.4 },
            { ...tipAt("pipB", top.x, top.y - 160), at: 0.7 },
            { ...tipAt("pipB", top.x, top.y - 110), at: 0.82 },
            { x: 0, y: 0, r: 0, at: 1 },
          ],
          2000,
        );
        drops(fx, top.x, top.y - 110, 4, 1600, "rgba(235,236,220,0.95)");
        return 2000;
      }
      animate(
        els.pipB,
        [
          { x: 0, y: 0, r: 0, at: 0 },
          { ...tipAt("pipB", wx, wy - 120), at: 0.4 },
          { ...tipAt("pipB", wx, wy - 10), at: 0.7 },
          { ...tipAt("pipB", A.plate[0], A.plate[1] - 120), at: 1 },
        ],
        ms,
        "forwards",
      );
      pipBPose.current = "held";
      return ms;
    }
    case "pipB": {
      animate(
        els.pipB,
        [
          { x: 0, y: 0, at: 0 },
          { x: 0, y: -26, at: 0.5 },
          { x: 0, y: -18, at: 1 },
        ],
        500,
        "forwards",
      );
      return 500;
    }
    case "copper": {
      if (e.task !== "copper") {
        animate(
          els.copper,
          [
            { x: 0, y: 0, at: 0 },
            { x: 0, y: -18, at: 0.5 },
            { x: 0, y: 0, at: 1 },
          ],
          ms,
        );
        return ms;
      }
      const top = A.sleeveC;
      const c = center("copper");
      animate(
        els.copper,
        [
          { x: 0, y: 0, at: 0 },
          { x: (top[0] - c.x) * 0.6, y: top[1] - 300 - c.y, r: -40, at: 0.3 },
          { x: top[0] + 60 - c.x, y: top[1] - 230 - c.y, r: -125, at: 0.42 },
          { x: top[0] + 60 - c.x, y: top[1] - 230 - c.y, r: -125, at: 0.82 },
          { x: 0, y: 0, at: 1 },
        ],
        ms,
      );
      drops(fx, top[0], top[1] - 170, 5, ms * 0.42, "rgba(60,160,230,0.95)");
      return ms;
    }
    case "sleeve": {
      const id = `sleeve${sc.sleeve ?? "T"}`;
      requestAnimationFrame(() =>
        animate(
          els[id],
          [
            { x: 0, y: 0, s: 0.2, o: 0, at: 0 },
            { x: 0, y: 0, s: 1.04, o: 1, at: 0.75 },
            { x: 0, y: 0, s: 1, o: 1, at: 1 },
          ],
          ms,
        ),
      );
      return ms;
    }
    case "goggles":
    case "coat":
    case "gloves": {
      const el = els[e.spot];
      if (!sc.worn[e.spot]) return 400; // taking gloves off at clean up: they just reappear on the bench
      animate(
        el,
        [
          { x: 0, y: 0, at: 0 },
          { x: 0, y: -140, s: 1.25, o: 1, at: 0.5 },
          { x: 0, y: -420, s: 1.8, o: 0, at: 1 },
        ],
        ms,
        "forwards",
      );
      return ms;
    }
    case "lid":
    case "switch":
    case "pipA":
    case "pencil":
      return ms;
  }
}
