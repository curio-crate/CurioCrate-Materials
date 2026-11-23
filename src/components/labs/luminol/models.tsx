"use client";
/* eslint-disable react-hooks/immutability -- React Three Fiber's model: three.js materials are mutable objects that are updated in place. */

/*
 * The lab's 3D objects, built from code: lathe profiles for glassware, rounded boxes for the kit, and labels drawn
 * on canvas. No model or image files are downloaded, so nothing depends on another website and the whole lab works
 * behind a school's web filter. Units are meters; the bench top is y = 0.
 */
import { RoundedBox } from "@react-three/drei";
import { useMemo, type ReactNode } from "react";
import * as THREE from "three";

export type Quality = "high" | "low";

// ---------- Labels drawn on canvas ----------

type Line = { text: string; size: number; weight?: number; color?: string; mono?: boolean; gap?: number };
const labelCache = new Map<string, THREE.CanvasTexture>();

/** A printed label as a texture. Cached by content, so the same label is only drawn once. */
export function labelTexture(lines: Line[], opts: { w?: number; h?: number; bg?: string; fg?: string; align?: CanvasTextAlign; border?: string; pad?: number } = {}) {
  const key = JSON.stringify([lines, opts]);
  const hit = labelCache.get(key);
  if (hit) return hit;
  const { w = 512, h = 256, bg = "#ffffff", fg = "#0b1b3a", align = "center", border, pad = 28 } = opts;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = 6;
    g.strokeRect(10, 10, w - 20, h - 20);
  }
  const total = lines.reduce((n, l) => n + l.size * 1.18 + (l.gap ?? 0), 0);
  let y = (h - total) / 2;
  g.textAlign = align;
  g.textBaseline = "top";
  for (const l of lines) {
    g.fillStyle = l.color ?? fg;
    g.font = `${l.weight ?? 600} ${l.size}px ${l.mono ? "ui-monospace, Menlo, monospace" : "system-ui, -apple-system, Segoe UI, sans-serif"}`;
    g.fillText(l.text, align === "center" ? w / 2 : pad, y, w - pad * 2);
    y += l.size * 1.18 + (l.gap ?? 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  labelCache.set(key, t);
  return t;
}

/** A soft round glow sprite texture (for the luminol glow halo and lamp flares). */
let haloTex: THREE.CanvasTexture | null = null;
export function haloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

// ---------- Materials ----------

/** Glass. It never writes depth, so liquid inside a beaker or tube is still drawn (and seen glowing) through it. */
export function useGlass(quality: Quality, tint = "#ffffff") {
  return useMemo(
    () =>
      quality === "high"
        ? new THREE.MeshPhysicalMaterial({ color: tint, transmission: 1, roughness: 0.04, thickness: 0.004, ior: 1.47, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.05 })
        : new THREE.MeshStandardMaterial({ color: tint, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, envMapIntensity: 1.4, depthWrite: false }),
    [quality, tint],
  );
}

// ---------- Glassware profiles ----------

const v = (x: number, y: number) => new THREE.Vector2(x, y);
const TUBE_PROFILE = [v(0, 0), v(0.007, 0.0015), v(0.012, 0.006), v(0.0145, 0.014), v(0.0145, 0.118), v(0.016, 0.121)];
const BEAKER_PROFILE = [v(0, 0), v(0.043, 0), v(0.045, 0.003), v(0.045, 0.088), v(0.048, 0.092)];
const WASTE_PROFILE = [v(0, 0), v(0.058, 0), v(0.06, 0.003), v(0.06, 0.112), v(0.064, 0.117)];
const BOTTLE_PROFILE = [v(0, 0), v(0.029, 0), v(0.031, 0.004), v(0.031, 0.082), v(0.027, 0.095), v(0.013, 0.104), v(0.013, 0.112), v(0, 0.112)];
const FLASK_PROFILE = [v(0, 0), v(0.05, 0), v(0.052, 0.005), v(0.022, 0.09), v(0.013, 0.1), v(0.013, 0.135), v(0.015, 0.138)];

function useLathe(points: THREE.Vector2[], segments = 40) {
  return useMemo(() => new THREE.LatheGeometry(points, segments), [points, segments]);
}

// ---------- Objects ----------

/** One numbered sample tube with a white cap and a printed number band. */
export function SampleTube({ n, quality, fill = 0.58, pipetteIn = false }: { n: number; quality: Quality; fill?: number; pipetteIn?: boolean }) {
  const geo = useLathe(TUBE_PROFILE, quality === "high" ? 32 : 18);
  const glass = useGlass(quality);
  const band = useMemo(() => labelTexture([{ text: String(n), size: 150, weight: 800 }], { w: 256, h: 256, bg: "#f4f7fb", fg: "#0b1b3a" }), [n]);
  return (
    <group>
      <mesh geometry={geo} material={glass} castShadow />
      {/* the sample: clear liquid */}
      <mesh position={[0, 0.004 + (0.11 * fill) / 2, 0]}>
        <cylinderGeometry args={[0.0128, 0.0128, 0.11 * fill, 18]} />
        <meshPhysicalMaterial color="#eef6ff" transparent opacity={0.42} roughness={0.05} transmission={quality === "high" ? 0.6 : 0} />
      </mesh>
      {/* number band */}
      <mesh position={[0, 0.086, 0]}>
        <cylinderGeometry args={[0.0148, 0.0148, 0.024, 24, 1, true]} />
        <meshStandardMaterial map={band} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      {/* cap (off while the pipette is in the tube) */}
      {!pipetteIn && (
        <mesh position={[0, 0.129, 0]} castShadow>
          <cylinderGeometry args={[0.0172, 0.0172, 0.018, 24]} />
          <meshStandardMaterial color="#f7f9fc" roughness={0.45} />
        </mesh>
      )}
    </group>
  );
}

/** The tube rack, a white moulded block with six holes. */
export function Rack({ children }: { children?: ReactNode }) {
  return (
    <group>
      <RoundedBox args={[0.47, 0.05, 0.075]} radius={0.01} smoothness={3} position={[0, 0.025, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#e9eef6" roughness={0.55} />
      </RoundedBox>
      <mesh position={[0, 0.0505, 0.0376]}>
        <planeGeometry args={[0.44, 0.03]} />
        <meshStandardMaterial map={labelTexture([{ text: "SAMPLE TUBES 1–6  ·  1 in 100 → 1 in 1,000,000  ·  6 = water", size: 26, weight: 600, mono: true }], { w: 1024, h: 64, bg: "#e9eef6", fg: "#3a4a66" })} roughness={0.7} />
      </mesh>
      {children}
    </group>
  );
}

/**
 * A beaker. `level` 0..1 fills it; `glow` 0..1 makes the liquid give off blue light (only ever set while the beaker
 * is in the blackout sleeve, from the glow model).
 */
export function BeakerModel({ label, level, glow = 0, quality, waste = false, tint = "#e8f3ff" }: { label: string; level: number; glow?: number; quality: Quality; waste?: boolean; tint?: string }) {
  const geo = useLathe(waste ? WASTE_PROFILE : BEAKER_PROFILE, quality === "high" ? 40 : 20);
  const glass = useGlass(quality);
  const r = waste ? 0.057 : 0.0425;
  const hMax = waste ? 0.1 : 0.078;
  const h = Math.max(0.0005, hMax * Math.min(1, level));
  const sticker = useMemo(() => labelTexture([{ text: label, size: waste ? 64 : 70, weight: 800 }], { w: 512, h: 160, bg: "#ffffff", fg: waste ? "#9a2b22" : "#0b1b3a", border: waste ? "#c23a32" : "#1670d4" }), [label, waste]);
  const marks = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 3;
    g.font = "600 18px system-ui";
    for (let i = 1; i <= 5; i++) {
      const y = 236 - i * 40;
      g.beginPath();
      g.moveTo(24, y);
      g.lineTo(i % 2 ? 54 : 70, y);
      g.stroke();
      if (i % 2 === 0) g.fillText(`${i * 10}`, 76, y - 9);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  // Not transmissive: a transmissive liquid inside transmissive glass samples the dark sleeve and hides its own glow.
  const liquid = useMemo(() => new THREE.MeshPhysicalMaterial({ color: tint, transparent: true, opacity: 0.55, roughness: 0.04, emissive: new THREE.Color("#3a74ff"), emissiveIntensity: 0, toneMapped: false }), [tint]);
  liquid.emissiveIntensity = glow * 1.15;
  liquid.opacity = 0.42 + glow * 0.4;
  liquid.color.set(glow > 0 ? "#cfe0ff" : tint);
  return (
    <group>
      <mesh geometry={geo} material={glass} castShadow />
      <mesh position={[0, 0.003 + h / 2, 0]} material={liquid} visible={level > 0.001}>
        <cylinderGeometry args={[r - 0.0015, r - 0.0015, h, 32]} />
      </mesh>
      {/* graduations */}
      <mesh position={[0, hMax / 2 + 0.004, 0]} rotation={[0, Math.PI * 0.12, 0]}>
        <cylinderGeometry args={[r + 0.0007, r + 0.0007, hMax, 32, 1, true, -0.5, 1]} />
        <meshBasicMaterial map={marks} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {/* sticker label on the front */}
      <mesh position={[0, waste ? 0.07 : 0.055, r + 0.0015]}>
        <planeGeometry args={[waste ? 0.07 : 0.056, waste ? 0.022 : 0.0175]} />
        <meshStandardMaterial map={sticker} roughness={0.8} />
      </mesh>
    </group>
  );
}

/** A pre-measured solution bottle with a colored cap and a wrap-around label. */
export function SolutionBottle({ which }: { which: "A" | "B" }) {
  const geo = useLathe(BOTTLE_PROFILE, 36);
  const wrap = useMemo(
    () =>
      labelTexture(
        [
          { text: `SOLUTION ${which}`, size: 62, weight: 800, gap: 6 },
          { text: which === "A" ? "Luminol · basic solution" : "Oxidizer", size: 36, weight: 600 },
          { text: "Pre-measured · Luminol Forensics Kit", size: 26, weight: 500, color: "#5b6b86" },
        ],
        { w: 1024, h: 256, bg: "#ffffff", fg: "#0b1b3a", border: which === "A" ? "#1670d4" : "#0e9f9a" },
      ),
    [which],
  );
  return (
    <group>
      <mesh geometry={geo} castShadow>
        <meshPhysicalMaterial color="#f3f5f8" roughness={0.42} clearcoat={0.4} clearcoatRoughness={0.4} />
      </mesh>
      <mesh position={[0, 0.048, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <cylinderGeometry args={[0.0313, 0.0313, 0.056, 40, 1, true, 0, Math.PI * 1.6]} />
        <meshStandardMaterial map={wrap} roughness={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.121, 0]} castShadow>
        <cylinderGeometry args={[0.0155, 0.0155, 0.02, 28]} />
        <meshStandardMaterial color={which === "A" ? "#1670d4" : "#0e9f9a"} roughness={0.35} />
      </mesh>
    </group>
  );
}

/** A glass dropper pipette with a blue rubber bulb. `loaded` shows sample drawn up inside. Origin at the tip. */
export function PipetteModel({ quality, loaded }: { quality: Quality; loaded: boolean }) {
  const glass = useGlass(quality);
  return (
    <group>
      {/* tapered tip */}
      <mesh position={[0, 0.012, 0]} material={glass}>
        <cylinderGeometry args={[0.0045, 0.0014, 0.024, 16, 1, true]} />
      </mesh>
      <mesh position={[0, 0.062, 0]} material={glass} castShadow>
        <cylinderGeometry args={[0.0045, 0.0045, 0.076, 16, 1, true]} />
      </mesh>
      {loaded && (
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.0036, 0.0016, 0.034, 12]} />
          <meshStandardMaterial color="#dcecff" transparent opacity={0.75} roughness={0.1} />
        </mesh>
      )}
      <mesh position={[0, 0.111, 0]} scale={[1, 1.35, 1]} castShadow>
        <sphereGeometry args={[0.0105, 24, 16]} />
        <meshPhysicalMaterial color="#2d5fd6" roughness={0.38} clearcoat={0.6} />
      </mesh>
      <mesh position={[0, 0.098, 0]}>
        <cylinderGeometry args={[0.0062, 0.0062, 0.008, 16]} />
        <meshPhysicalMaterial color="#2d5fd6" roughness={0.38} />
      </mesh>
    </group>
  );
}

/** A pair of nitrile gloves lying flat. */
export function GlovesModel() {
  const one = (x: number, flip: number) => (
    <group position={[x, 0, 0]} rotation={[0, flip * 0.18, 0]}>
      <RoundedBox args={[0.075, 0.012, 0.09]} radius={0.005} smoothness={3} position={[0, 0.006, 0]} castShadow>
        <meshPhysicalMaterial color="#3d7fe0" roughness={0.6} sheen={0.6} sheenColor="#9cc4ff" />
      </RoundedBox>
      {[-0.027, -0.009, 0.009, 0.027].map((fx, i) => (
        <mesh key={i} position={[fx, 0.006, -0.068 + Math.abs(fx) * 0.25]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.0075, 0.04 - i * 0.002, 4, 10]} />
          <meshPhysicalMaterial color="#3d7fe0" roughness={0.6} sheen={0.6} sheenColor="#9cc4ff" />
        </mesh>
      ))}
      <mesh position={[flip * 0.045, 0.006, 0.004]} rotation={[Math.PI / 2, 0, flip * 0.9]} castShadow>
        <capsuleGeometry args={[0.008, 0.03, 4, 10]} />
        <meshPhysicalMaterial color="#3d7fe0" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.006, 0.058]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.03, 0.034, 0.03, 20, 1, true]} />
        <meshPhysicalMaterial color="#3576d6" roughness={0.65} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
  return (
    <group>
      {one(-0.045, -1)}
      {one(0.05, 1)}
    </group>
  );
}

/** Classroom safety goggles. */
export function GogglesModel({ quality }: { quality: Quality }) {
  const lens = useGlass(quality, "#d9f3ff");
  return (
    <group rotation={[-0.25, 0, 0]}>
      <RoundedBox args={[0.165, 0.058, 0.03]} radius={0.022} smoothness={4} position={[0, 0.034, 0]} castShadow>
        <meshPhysicalMaterial color="#1d2b44" roughness={0.5} clearcoat={0.3} />
      </RoundedBox>
      <RoundedBox args={[0.15, 0.044, 0.034]} radius={0.017} smoothness={4} position={[0, 0.034, 0.002]} material={lens} />
      <mesh position={[0, 0.03, -0.045]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.085, 0.006, 8, 40, Math.PI]} />
        <meshStandardMaterial color="#2a3a58" roughness={0.8} />
      </mesh>
    </group>
  );
}

/** The 60-page student manual. */
export function ManualModel() {
  const cover = useMemo(
    () =>
      labelTexture(
        [
          { text: "LUMINOL", size: 74, weight: 900, color: "#7ee6ff", gap: 4 },
          { text: "FORENSICS KIT", size: 44, weight: 800, color: "#ffffff", gap: 30 },
          { text: "Student manual", size: 36, weight: 600, color: "#cfe0ff" },
          { text: "Case LMN-2026", size: 30, weight: 600, mono: true, color: "#9db8e8", gap: 30 },
          { text: "A.0 → A.5", size: 30, weight: 600, color: "#9db8e8" },
        ],
        { w: 512, h: 680, bg: "#0b2350", fg: "#ffffff", border: "#2a5aa8" },
      ),
    [],
  );
  return (
    <group>
      <RoundedBox args={[0.16, 0.012, 0.215]} radius={0.003} smoothness={2} position={[0, 0.006, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#f4f1e8" roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 0.0122, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.158, 0.212]} />
        <meshStandardMaterial map={cover} roughness={0.55} />
      </mesh>
    </group>
  );
}

/** The blackout sleeve: a lined black hood that blocks room light. The opening faces +z. */
export function SleeveModel() {
  const tag = useMemo(() => labelTexture([{ text: "BLACKOUT SLEEVE", size: 54, weight: 800, color: "#e8f0ff" }], { w: 512, h: 96, bg: "#141821", fg: "#ffffff" }), []);
  const cloth = <meshPhysicalMaterial color="#0c0e13" roughness={0.95} sheen={1} sheenColor="#1f2633" sheenRoughness={0.8} />;
  // Matte black lining: it should swallow light, so only the liquid itself is seen glowing.
  const inside = <meshStandardMaterial color="#000000" roughness={1} envMapIntensity={0} />;
  const W = 0.3,
    H = 0.27,
    D = 0.32,
    T = 0.012;
  return (
    <group>
      {/* back, sides, roof, floor */}
      <mesh position={[0, H / 2, -D / 2 + T / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, H, T]} />
        {cloth}
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (W / 2 - T / 2), H / 2, 0]} castShadow>
          <boxGeometry args={[T, H, D]} />
          {cloth}
        </mesh>
      ))}
      <mesh position={[0, H - T / 2, 0]} castShadow>
        <boxGeometry args={[W, T, D]} />
        {cloth}
      </mesh>
      <mesh position={[0, T / 2, 0]} receiveShadow>
        <boxGeometry args={[W, T, D]} />
        {inside}
      </mesh>
      {/* inner lining, so no light bounces around inside */}
      <mesh position={[0, H / 2, -D / 2 + T + 0.001]}>
        <planeGeometry args={[W - 2 * T, H - 2 * T]} />
        {inside}
      </mesh>
      {/* the hood: a soft frame around the opening, with flaps folded back */}
      <mesh position={[0, H - 0.03, D / 2]} rotation={[0.35, 0, 0]} castShadow>
        <boxGeometry args={[W + 0.02, 0.07, 0.008]} />
        {cloth}
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (W / 2 + 0.004), H / 2, D / 2 + 0.01]} rotation={[0, sx * 0.4, 0]} castShadow>
          <boxGeometry args={[0.008, H - 0.02, 0.06]} />
          {cloth}
        </mesh>
      ))}
      <mesh position={[0, H + 0.0005, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.22, 0.042]} />
        <meshStandardMaterial map={tag} roughness={0.8} />
      </mesh>
    </group>
  );
}

/** The kit box. `open` 0..1 swings the lid back on its hinge. */
export function KitBox({ open, glowLid = false }: { open: number; glowLid?: boolean }) {
  const W = 0.86,
    H = 0.19,
    D = 0.56,
    T = 0.014;
  const top = useMemo(
    () =>
      labelTexture(
        [
          { text: "CurioCrate", size: 60, weight: 800, color: "#7ee6ff", gap: 18 },
          { text: "LUMINOL", size: 118, weight: 900, color: "#ffffff" },
          { text: "FORENSICS KIT", size: 58, weight: 800, color: "#ffffff", gap: 22 },
          { text: "Case LMN-2026  ·  Grades 6–8", size: 34, weight: 600, mono: true, color: "#9db8e8" },
        ],
        { w: 1024, h: 666, bg: "#0a2152", fg: "#ffffff", border: "#2a5aa8" },
      ),
    [],
  );
  const side = useMemo(() => labelTexture([{ text: "REAL FORENSIC CHEMISTRY  ·  6 TUBES  ·  BLACKOUT SLEEVE", size: 34, weight: 700, mono: true, color: "#9fd8ff" }], { w: 1024, h: 96, bg: "#0d2a63", fg: "#ffffff" }), []);
  const shell = <meshPhysicalMaterial color="#0d2a63" roughness={0.38} clearcoat={0.55} clearcoatRoughness={0.3} />;
  const angle = -open * 1.92;
  return (
    <group>
      {/* base: floor and four walls */}
      <RoundedBox args={[W, T, D]} radius={0.004} smoothness={2} position={[0, T / 2, 0]} receiveShadow castShadow>
        {shell}
      </RoundedBox>
      {[
        [0, H / 2, D / 2 - T / 2, W, H, T],
        [0, H / 2, -D / 2 + T / 2, W, H, T],
        [W / 2 - T / 2, H / 2, 0, T, H, D],
        [-W / 2 + T / 2, H / 2, 0, T, H, D],
      ].map(([x, y, z, w, h, d], i) => (
        <RoundedBox key={i} args={[w, h, d]} radius={0.004} smoothness={2} position={[x, y, z]} castShadow receiveShadow>
          {shell}
        </RoundedBox>
      ))}
      <mesh position={[0, H / 2, D / 2 + 0.0005]}>
        <planeGeometry args={[W - 0.06, 0.05]} />
        <meshStandardMaterial map={side} roughness={0.5} />
      </mesh>
      {/* foam insert */}
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[W - 2 * T - 0.002, 0.07, D - 2 * T - 0.002]} />
        <meshStandardMaterial color="#1b2230" roughness={1} />
      </mesh>
      {/* lid, hinged at the back top edge */}
      <group position={[0, H, -D / 2]} rotation={[angle, 0, 0]}>
        <group position={[0, 0.016, D / 2]}>
          <RoundedBox args={[W + 0.012, 0.032, D + 0.012]} radius={0.006} smoothness={3} castShadow receiveShadow>
            <meshPhysicalMaterial color="#0d2a63" roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} emissive="#1c64ff" emissiveIntensity={glowLid ? 0.12 : 0} />
          </RoundedBox>
          <mesh position={[0, 0.0165, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[W - 0.04, D - 0.04]} />
            <meshPhysicalMaterial map={top} roughness={0.32} clearcoat={0.7} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** A wall switch for the room lights. */
export function LightSwitch({ on }: { on: boolean }) {
  const tag = useMemo(() => labelTexture([{ text: "ROOM LIGHTS", size: 40, weight: 800, color: "#cfe0ff" }], { w: 256, h: 64, bg: "#16233b", fg: "#ffffff" }), []);
  return (
    <group>
      <RoundedBox args={[0.085, 0.13, 0.012]} radius={0.006} smoothness={3} castShadow>
        <meshPhysicalMaterial color="#e9eef6" roughness={0.35} clearcoat={0.4} />
      </RoundedBox>
      <RoundedBox args={[0.026, 0.05, 0.02]} radius={0.005} smoothness={3} position={[0, 0, 0.012]} rotation={[on ? -0.35 : 0.35, 0, 0]}>
        <meshPhysicalMaterial color="#ffffff" roughness={0.3} emissive={on ? "#ffd27a" : "#000000"} emissiveIntensity={on ? 0.25 : 0} />
      </RoundedBox>
      <mesh position={[0, -0.095, 0]}>
        <planeGeometry args={[0.1, 0.025]} />
        <meshBasicMaterial map={tag} />
      </mesh>
    </group>
  );
}

/** Decorative glassware for the shelves (not interactive, so it is never highlighted or clickable). */
export function Flask({ quality, tint }: { quality: Quality; tint?: string }) {
  const geo = useLathe(FLASK_PROFILE, quality === "high" ? 32 : 16);
  const glass = useGlass(quality);
  return (
    <group>
      <mesh geometry={geo} material={glass} />
      {tint && (
        <mesh position={[0, 0.02, 0]}>
          <coneGeometry args={[0.045, 0.04, 24, 1, true]} />
          <meshStandardMaterial color={tint} transparent opacity={0.5} roughness={0.1} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
