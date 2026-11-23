"use client";
/* eslint-disable react-hooks/immutability, react-hooks/refs -- React Three Fiber's model: 3D objects, materials and refs are changed imperatively, every frame, outside React's render. */

/*
 * The 3D lab. Everything that changes the experiment goes through `act` (procedure.apply in the parent), so the
 * scene can never get ahead of, or disagree with, the procedure. The scene only decides how things look and move.
 *
 * Interaction, the same on mouse and touch:
 *   - drag a tool (a bottle, the pipette, a beaker) onto what it's used on, or
 *   - tap a tool to pick it up, then tap what to use it on, or
 *   - tap the thing the current step is about (the lid, a beaker, the sleeve) and the right tool is used.
 * Dragging empty space orbits the camera; pinch or scroll zooms.
 */
import { CameraControls, ContactShadows, Environment, Lightformer, RoundedBox, Sparkles, useCursor } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { createContext, Suspense, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { BeakerModel, Flask, GlovesModel, GogglesModel, haloTexture, KitBox, labelTexture, LightSwitch, ManualModel, PipetteModel, Rack, SampleTube, SleeveModel, SolutionBottle, type Quality } from "./models";
import { pairAction, tapAction } from "./interaction";
import { actionsFor, currentTask, glowOf, TASKS, type Action, type BeakerId, type ItemId, type State } from "./procedure";

export type SceneEvent = { n: number; action: Action; ok: boolean };
export type View = "intro" | "kit" | "bench" | "rack" | "sleeve" | "switch" | "observe";

export type SceneProps = {
  state: State;
  act: (a: Action) => boolean;
  onInspect: (item: ItemId) => void;
  onSleeve: () => void;
  onRefuse: (text: string) => void;
  lastEvent: SceneEvent | null;
  emphasis: boolean;
  quality: Quality;
  reducedMotion: boolean;
  observing: boolean;
  view: View;
  /** Changes whenever the camera should re-frame the current view (e.g. "Show me"). */
  viewKey: string;
  held: string | null;
  setHeld: (id: string | null) => void;
  onHover: (label: string | null) => void;
};

// ---------- Layout (meters; bench top at y = 0, back wall at z = -1) ----------

type P = [number, number, number];
const KIT: P = [-1.2, 0, -0.05];
const RACK: P = [0.06, 0, -0.33];
const SLEEVE: P = [0.9, 0, -0.12];
const WASTE: P = [0.42, 0, -0.14];
const SWITCH: P = [1.5, 0.62, -0.985];
const BEAKER_REST: Record<BeakerId, P> = { control: [-0.48, 0, 0.12], positive: [-0.25, 0, 0.12], test: [-0.02, 0, 0.12] };
const REST: Record<string, P> = {
  "bottle-A": [-0.5, 0, -0.3],
  "bottle-B": [-0.36, 0, -0.3],
  pipette: [0.22, 0.007, 0.27],
  rack: RACK,
  sleeve: SLEEVE,
  gloves: [-1.02, 0, 0.43],
  manual: [1.42, 0, 0.24],
  goggles: [-0.64, 0, 0.45],
  waste: WASTE,
  ...Object.fromEntries(Object.entries(BEAKER_REST).map(([k, p]) => [`beaker-${k}`, p])),
};
/** Where each kit item sits inside the box before the lid opens, and when it comes out (seconds after opening). */
const IN_BOX: Record<string, { at: P; delay: number }> = {
  manual: { at: [-1.2, 0.16, 0.02], delay: 0.2 },
  sleeve: { at: [-1.38, 0.09, 0.0], delay: 0.45 },
  rack: { at: [-1.18, 0.09, 0.13], delay: 0.65 },
  "bottle-A": { at: [-1.52, 0.09, -0.16], delay: 0.8 },
  "bottle-B": { at: [-1.44, 0.09, -0.16], delay: 0.9 },
  "beaker-control": { at: [-1.3, 0.09, -0.15], delay: 1.0 },
  "beaker-positive": { at: [-1.2, 0.09, -0.15], delay: 1.1 },
  "beaker-test": { at: [-1.1, 0.09, -0.15], delay: 1.2 },
  pipette: { at: [-0.95, 0.1, -0.12], delay: 1.32 },
  gloves: { at: [-0.98, 0.09, 0.13], delay: 1.45 },
};
const tubeX = (n: number) => RACK[0] + (n - 3.5) * 0.072;
const tubeTop = (n: number): P => [tubeX(n), 0.13, RACK[2]];
const SLEEVE_INSIDE: P = [SLEEVE[0], 0.014, SLEEVE[2] - 0.02];

const VIEWS: Record<View, [P, P]> = {
  intro: [[-0.35, 0.78, 1.25], [-1.15, 0.08, -0.05]],
  kit: [[-1.05, 1.12, 1.38], [-1.12, 0.02, -0.08]],
  bench: [[-0.12, 1.0, 1.5], [-0.08, 0.04, -0.06]],
  rack: [[-0.12, 0.62, 0.95], [-0.08, 0.06, -0.12]],
  sleeve: [[0.82, 0.48, 0.78], [0.78, 0.1, -0.14]],
  switch: [[0.98, 0.78, 0.82], [1.38, 0.55, -0.95]],
  observe: [[SLEEVE[0], 0.16, 0.3], [SLEEVE[0], 0.06, SLEEVE[2] - 0.05]],
};

const ITEM_OF: Record<string, ItemId> = { rack: "tubes", "bottle-A": "solutionA", "bottle-B": "solutionB", sleeve: "sleeve", pipette: "pipette", gloves: "gloves", manual: "manual", goggles: "goggles", waste: "waste" };
export const inspectItemFor = (id: string): ItemId | null => ITEM_OF[id] ?? (id.startsWith("tube-") ? "tubes" : id.startsWith("beaker-") ? "beakers" : null);
const TOOLS = new Set(["bottle-A", "bottle-B", "pipette", "beaker-control", "beaker-positive", "beaker-test"]);
const NAMES: Record<string, string> = { lid: "Kit lid", rack: "Sample tubes", "bottle-A": "Solution A", "bottle-B": "Solution B", sleeve: "Blackout sleeve", pipette: "Pipette", gloves: "Gloves", manual: "Student manual", goggles: "Safety goggles", waste: "Waste beaker", switch: "Room lights", "beaker-control": "CONTROL beaker", "beaker-positive": "POSITIVE beaker", "beaker-test": "TEST beaker" };
export const nameOf = (id: string) => NAMES[id] ?? (id.startsWith("tube-") ? `Tube ${id.slice(5)}` : id);

const where = (s: State, id: string): P => {
  if (id.startsWith("beaker-")) {
    const b = id.slice(7) as BeakerId;
    return s.sleeve === b ? SLEEVE_INSIDE : BEAKER_REST[b];
  }
  if (id.startsWith("tube-")) return [tubeX(Number(id.slice(5))), 0, RACK[2]];
  if (id === "switch") return SWITCH;
  return REST[id] ?? [0, 0, 0];
};

// ---------- Shared motion state (mutable, read every frame) ----------

type Anim = { id: string; kind: "pour" | "fill" | "drop" | "empty" | "carry"; to: P; start: number; dur: number };
type Motion = { drag: { id: string; point: THREE.Vector3 } | null; anim: Anim[]; openedAt: number | null; pipetteAt: P | null; reduced: boolean };
const MotionCtx = createContext<{ current: Motion }>({ current: { drag: null, anim: [], openedAt: null, pipetteAt: null, reduced: false } });

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * A movable object. Each frame it eases toward where it should be: in the box (before the reveal), flying out
 * (during the reveal), in someone's hand (dragging), mid-action (pouring, dropping), held up (picked), or at rest.
 */
function Movable({ id, rest, held, upright = 0, children, kit = false, onDown, onOver, onOut }: { id: string; rest: P; held: boolean; upright?: number; children: ReactNode; kit?: boolean; onDown: (e: ThreeEvent<PointerEvent>) => void; onOver: () => void; onOut: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const motion = useContext(MotionCtx);
  const placed = useRef(false);
  const box = IN_BOX[id];
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    const m = motion.current;
    const now = clock.elapsedTime;
    let pos: P = rest;
    let rx = 0,
      rz = upright,
      scale = 1,
      snap = m.reduced;
    if (kit && box) {
      if (m.openedAt === null) {
        pos = box.at;
        scale = id === "sleeve" ? 0.4 : 0.92;
        snap = true;
      } else {
        const t = clamp01((now - m.openedAt - box.delay) / 1.15);
        if (t < 1 && !m.reduced) {
          const e = ease(t);
          pos = [box.at[0] + (rest[0] - box.at[0]) * e, box.at[1] + (rest[1] - box.at[1]) * e + Math.sin(Math.PI * t) * 0.32, box.at[2] + (rest[2] - box.at[2]) * e];
          scale = id === "sleeve" ? 0.4 + 0.6 * e : 0.92 + 0.08 * e;
          rz = upright * e + (id === "pipette" ? 0 : Math.sin(Math.PI * t) * 0.25);
          snap = true;
        }
      }
    }
    const a = m.anim.find((x) => x.id === id && now - x.start < x.dur);
    if (m.drag?.id === id) {
      pos = [m.drag.point.x, m.drag.point.y, m.drag.point.z];
      rz = id === "pipette" ? 0 : upright;
    } else if (a) {
      const t = clamp01((now - a.start) / a.dur);
      const lift = a.kind === "carry" ? 0 : 1;
      if (a.kind === "pour" || a.kind === "empty") {
        pos = [a.to[0] + 0.085, a.to[1] + 0.15, a.to[2]];
        rz = t > 0.18 && t < 0.82 ? 1.95 : 0.2;
      } else if (a.kind === "fill") {
        pos = [a.to[0], a.to[1] + (t > 0.3 && t < 0.7 ? -0.02 : 0.07) * lift, a.to[2]];
        rz = 0;
      } else if (a.kind === "drop") {
        pos = [a.to[0], a.to[1] + 0.13, a.to[2]];
        rz = 0;
      } else {
        pos = t < 0.55 ? [a.to[0], 0.05, a.to[2] + 0.32] : a.to;
      }
    } else if (held) {
      if (id === "pipette" && m.pipetteAt) pos = [m.pipetteAt[0], m.pipetteAt[1], m.pipetteAt[2]];
      else pos = [rest[0], rest[1] + 0.09, rest[2]];
      rz = id === "pipette" ? 0 : upright;
      rx = Math.sin(now * 2.2) * 0.03;
    }
    if (id === "pipette" && !held && !a && m.drag?.id !== id) rz = Math.PI / 2;
    const k = snap ? 1 : 1 - Math.exp(-dt * 9);
    g.position.x += (pos[0] - g.position.x) * k;
    g.position.y += (pos[1] - g.position.y) * k;
    g.position.z += (pos[2] - g.position.z) * k;
    g.rotation.x += (rx - g.rotation.x) * k;
    g.rotation.z += (rz - g.rotation.z) * k;
    g.scale.setScalar(g.scale.x + (scale - g.scale.x) * (snap ? 1 : k));
    if (!placed.current) {
      g.position.set(...pos);
      placed.current = true;
    }
  });
  return (
    <group
      ref={ref}
      onPointerDown={onDown}
      onPointerOver={(e) => {
        e.stopPropagation();
        onOver();
      }}
      onPointerOut={onOut}
    >
      {children}
    </group>
  );
}

/** A soft pulsing ring on the bench under whatever the current step is about. */
function Ring({ at, r, strong, vertical = false }: { at: P; r: number; strong: boolean; vertical?: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#7ee6ff", transparent: true, depthWrite: false, toneMapped: false }), []);
  useFrame(({ clock }) => {
    const p = (Math.sin(clock.elapsedTime * 3.2) + 1) / 2;
    mat.opacity = (strong ? 0.55 : 0.22) + p * (strong ? 0.4 : 0.18);
    ref.current?.scale.setScalar(1 + p * (strong ? 0.12 : 0.05));
  });
  return (
    <mesh ref={ref} position={vertical ? [at[0], at[1], at[2] + 0.012] : [at[0], 0.0015, at[2]]} rotation={vertical ? [0, 0, 0] : [-Math.PI / 2, 0, 0]} material={mat}>
      <ringGeometry args={[r, r + (strong ? 0.009 : 0.005), 48]} />
    </mesh>
  );
}

/** The drop falling from the pipette and the stream from a bottle: short-lived effects driven by the last action. */
function Effects() {
  const motion = useContext(MotionCtx);
  const drop = useRef<THREE.Mesh>(null);
  const stream = useRef<THREE.Mesh>(null);
  const ripple = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    const m = motion.current;
    const d = m.anim.find((a) => a.kind === "drop" && now - a.start < a.dur);
    if (drop.current) {
      drop.current.visible = !!d;
      if (d) {
        const t = clamp01((now - d.start - 0.18) / 0.32);
        drop.current.visible = t > 0 && t < 1;
        drop.current.position.set(d.to[0], d.to[1] + 0.125 - t * t * 0.1, d.to[2]);
      }
    }
    if (ripple.current) {
      const t = d ? clamp01((now - d.start - 0.48) / 0.4) : 1;
      ripple.current.visible = !!d && t > 0 && t < 1;
      if (d) {
        ripple.current.position.set(d.to[0], d.to[1] + 0.04, d.to[2]);
        ripple.current.scale.setScalar(0.3 + t * 1.2);
        (ripple.current.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - t);
      }
    }
    const p = m.anim.find((a) => (a.kind === "pour" || a.kind === "empty") && now - a.start < a.dur);
    if (stream.current) {
      const t = p ? (now - p.start) / p.dur : 0;
      stream.current.visible = !!p && t > 0.25 && t < 0.78;
      if (p) stream.current.position.set(p.to[0] + 0.012, p.to[1] + 0.085, p.to[2]);
    }
  });
  return (
    <>
      <mesh ref={drop} visible={false}>
        <sphereGeometry args={[0.0042, 12, 10]} />
        <meshPhysicalMaterial color="#e6f2ff" roughness={0.02} transmission={0.6} transparent opacity={0.9} />
      </mesh>
      <mesh ref={ripple} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.01, 0.013, 32]} />
        <meshBasicMaterial color="#cfe8ff" transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh ref={stream} visible={false}>
        <cylinderGeometry args={[0.0028, 0.002, 0.12, 10]} />
        <meshPhysicalMaterial color="#e6f2ff" roughness={0.02} transparent opacity={0.7} />
      </mesh>
    </>
  );
}

/** The room: floor, walls, shelving and light strips, plus the bench and its cabinets. Decorative, never interactive. */
function Room({ quality }: { quality: Quality }) {
  const sign = useMemo(
    () =>
      labelTexture(
        [
          { text: "FORENSIC CHEMISTRY", size: 54, weight: 800, color: "#e8f2ff", gap: 6 },
          { text: "EVIDENCE UNIT  ·  BENCH 2", size: 30, weight: 600, mono: true, color: "#7ee6ff" },
        ],
        { w: 1024, h: 200, bg: "#0b1730", fg: "#ffffff" },
      ),
    [],
  );
  const notice = useMemo(
    () =>
      labelTexture(
        [
          { text: "GOGGLES + GLOVES", size: 46, weight: 800, color: "#0b1b3a", gap: 6 },
          { text: "for every step with liquids", size: 30, weight: 600, color: "#3a4a66", gap: 10 },
          { text: "Used solution → waste beaker", size: 30, weight: 600, color: "#9a2b22" },
        ],
        { w: 512, h: 300, bg: "#fff6d6", fg: "#0b1b3a", border: "#d69614" },
      ),
    [],
  );
  const epoxy = <meshPhysicalMaterial color="#0d1424" roughness={0.38} clearcoat={0.85} clearcoatRoughness={0.18} />;
  return (
    <group>
      {/* floor and walls */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.92, 0.4]} receiveShadow>
        <planeGeometry args={[9, 6]} />
        <meshPhysicalMaterial color="#070d1a" roughness={0.35} clearcoat={0.6} />
      </mesh>
      <mesh position={[0, 0.6, -1.0]} receiveShadow>
        <planeGeometry args={[9, 3.2]} />
        <meshStandardMaterial color="#0a1426" roughness={0.85} />
      </mesh>
      {/* wall panels with seams */}
      {[-2.4, -1.2, 0, 1.2, 2.4].map((x) => (
        <mesh key={x} position={[x, 0.95, -0.995]}>
          <planeGeometry args={[1.16, 0.9]} />
          <meshStandardMaterial color="#0d1a31" roughness={0.6} metalness={0.2} />
        </mesh>
      ))}
      {/* backsplash and its light strip */}
      <mesh position={[0, 0.18, -0.99]}>
        <planeGeometry args={[4.1, 0.36]} />
        <meshPhysicalMaterial color="#101d36" roughness={0.3} clearcoat={0.5} />
      </mesh>
      {/* shelf with glassware, lit from underneath */}
      <RoundedBox args={[3.4, 0.03, 0.22]} radius={0.006} smoothness={2} position={[-0.3, 0.6, -0.89]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#1a2a48" roughness={0.4} clearcoat={0.4} />
      </RoundedBox>
      <mesh position={[-0.3, 0.582, -0.8]}>
        <boxGeometry args={[3.3, 0.006, 0.01]} />
        <meshBasicMaterial color="#7ee6ff" toneMapped={false} />
      </mesh>
      {[-1.6, -1.35, -1.1, -0.55, -0.3, 0.6, 0.85].map((x, i) => (
        <group key={x} position={[x, 0.615, -0.89]} scale={i % 3 === 0 ? 1.25 : 1}>
          <Flask quality={quality} tint={i % 2 ? "#7ee6ff" : undefined} />
        </group>
      ))}
      <mesh position={[1.05, 1.15, -0.99]}>
        <planeGeometry args={[1.25, 0.245]} />
        <meshStandardMaterial map={sign} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.35} roughness={0.6} />
      </mesh>
      <mesh position={[-1.75, 0.95, -0.99]}>
        <planeGeometry args={[0.42, 0.25]} />
        <meshStandardMaterial map={notice} roughness={0.8} />
      </mesh>
      {/* ceiling light panels (seen in reflections and at the top of the frame) */}
      {[-1.2, 0.3, 1.8].map((x) => (
        <mesh key={x} position={[x, 2.1, -0.2]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.9, 0.3]} />
          <meshBasicMaterial color="#cfe4ff" toneMapped={false} />
        </mesh>
      ))}
      {/* the bench: epoxy top, glowing front edge, cabinets */}
      <RoundedBox args={[4.1, 0.05, 1.25]} radius={0.012} smoothness={3} position={[0, -0.025, 0.05]} receiveShadow castShadow>
        {epoxy}
      </RoundedBox>
      <mesh position={[0, -0.052, 0.676]}>
        <boxGeometry args={[4.08, 0.004, 0.004]} />
        <meshBasicMaterial color="#3fb8ff" toneMapped={false} />
      </mesh>
      {[-1.5, -0.5, 0.5, 1.5].map((x) => (
        <group key={x}>
          <RoundedBox args={[0.96, 0.82, 0.04]} radius={0.01} smoothness={2} position={[x, -0.48, 0.6]} receiveShadow>
            <meshPhysicalMaterial color="#121e36" roughness={0.45} clearcoat={0.35} />
          </RoundedBox>
          <mesh position={[x, -0.16, 0.625]}>
            <boxGeometry args={[0.3, 0.012, 0.012]} />
            <meshStandardMaterial color="#9fb3d1" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Lights that follow the room-light switch and dim further while you look into the sleeve. */
function Lighting({ room, observing, quality }: { room: State["room"]; observing: boolean; quality: Quality }) {
  const hemi = useRef<THREE.HemisphereLight>(null);
  const key = useRef<THREE.SpotLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((s) => s.scene);
  useFrame((_, dt) => {
    // Lights off is a dim classroom, not a void: light from the hall and the shelf strip still shows the bench.
    const target = (room === "dark" ? 0.34 : 1) * (observing ? 0.2 : 1);
    const k = 1 - Math.exp(-dt * 3);
    if (hemi.current) hemi.current.intensity += (1.35 * target - hemi.current.intensity) * k;
    if (key.current) key.current.intensity += (34 * target - key.current.intensity) * k;
    if (fill.current) fill.current.intensity += (1.3 * target - fill.current.intensity) * k;
    scene.environmentIntensity += (Math.max(0.08, target) * 1.1 - scene.environmentIntensity) * k;
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={["#d6e6ff", "#16203a", 1.35]} />
      <spotLight ref={key} position={[0.2, 2.2, 1.3]} angle={0.75} penumbra={0.85} intensity={34} color="#f4f8ff" castShadow={quality === "high"} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} />
      <directionalLight ref={fill} position={[-2, 1.2, 1.5]} intensity={1.3} color="#9fc6ff" />
      {/* the shelf light strip: always on, it's what makes the room readable with the lights off */}
      <StripLight />
    </>
  );
}

/** The LED bar under the shelf, as a long thin area light, so it reflects in the bench as a streak like the real thing. */
function StripLight() {
  useMemo(() => RectAreaLightUniformsLib.init(), []);
  return <rectAreaLight args={["#8fe8ff", 9, 3.3, 0.03]} position={[-0.3, 0.576, -0.8]} rotation={[-Math.PI / 2, 0, 0]} />;
}

/** The luminol glow inside the sleeve: the beaker's liquid, a soft halo and the light it throws on the lining. */
function GlowLight({ glow }: { glow: number }) {
  const light = useRef<THREE.PointLight>(null);
  const halo = useRef<THREE.Sprite>(null);
  const tex = useMemo(() => haloTexture(), []);
  useFrame(({ clock }, dt) => {
    const flicker = 1 + Math.sin(clock.elapsedTime * 1.7) * 0.03;
    const k = 1 - Math.exp(-dt * 2.5);
    if (light.current) light.current.intensity += (glow * 0.035 * flicker - light.current.intensity) * k;
    if (halo.current) {
      const mat = halo.current.material as THREE.SpriteMaterial;
      mat.opacity += (glow * 0.7 * flicker - mat.opacity) * k;
      halo.current.scale.setScalar(0.09 + glow * 0.09);
    }
  });
  return (
    <group position={[SLEEVE_INSIDE[0], 0.05, SLEEVE_INSIDE[2]]}>
      <pointLight ref={light} intensity={0} distance={0.22} decay={2} color="#4f86ff" />
      <sprite ref={halo}>
        <spriteMaterial map={tex} color="#5b8cff" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    </group>
  );
}

function Lab(props: SceneProps) {
  const { state: s, held, setHeld, quality, emphasis, observing, view, viewKey, reducedMotion, lastEvent } = props;
  const motion = useRef<Motion>({ drag: null, anim: [], openedAt: null, pipetteAt: null, reduced: reducedMotion });
  motion.current.reduced = reducedMotion;
  const controls = useRef<CameraControls>(null);
  const { camera, gl, clock } = useThree();
  const aspect = useThree((st) => st.size.width / Math.max(1, st.size.height));
  const [hover, setHover] = useState<string | null>(null);
  useCursor(!!hover);
  const gesture = useRef<{ id: string; x: number; y: number; dragging: boolean } | null>(null);
  const latest = useRef(props);
  latest.current = props;

  // Lid opened: start the reveal.
  useEffect(() => {
    if (s.lidOpen && motion.current.openedAt === null) motion.current.openedAt = clock.elapsedTime;
  }, [s.lidOpen, clock]);

  // Play the animation for each accepted action.
  useEffect(() => {
    if (!lastEvent?.ok) return;
    const a = lastEvent.action;
    const now = clock.elapsedTime;
    const push = (x: Omit<Anim, "start">) => (motion.current.anim = [...motion.current.anim.filter((y) => now - y.start < y.dur), { ...x, start: now }]);
    if (a.type === "pour") push({ id: `bottle-${a.bottle}`, kind: "pour", to: BEAKER_REST[a.beaker], dur: 1.4 });
    if (a.type === "fillPipette") {
      push({ id: "pipette", kind: "fill", to: tubeTop(a.tube), dur: 0.9 });
      motion.current.pipetteAt = [tubeX(a.tube), 0.2, RACK[2]];
    }
    if (a.type === "drop") {
      push({ id: "pipette", kind: "drop", to: BEAKER_REST[a.beaker], dur: 0.75 });
      motion.current.pipetteAt = [BEAKER_REST[a.beaker][0], 0.13, BEAKER_REST[a.beaker][2]];
    }
    if (a.type === "empty") push({ id: `beaker-${a.beaker}`, kind: "empty", to: WASTE, dur: 1.3 });
    if (a.type === "toSleeve") push({ id: `beaker-${a.beaker}`, kind: "carry", to: SLEEVE_INSIDE, dur: 1.0 });
  }, [lastEvent, clock]);

  // The pipette is put down once its three drops are out.
  useEffect(() => {
    if (s.pipette === null && held === "pipette" && !actionsFor(s).some((o) => o.action.type === "fillPipette")) {
      const id = setTimeout(() => setHeld(null), 800);
      return () => clearTimeout(id);
    }
  }, [s, held, setHeld]);
  useEffect(() => {
    if (held !== "pipette") motion.current.pipetteAt = null;
  }, [held]);

  // Camera: frame each step.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const [p0, t] = VIEWS[view];
    // Narrow (portrait) screens see less across, so step back to keep the same things in frame.
    const back = Math.min(2.3, Math.max(1, 1.45 / aspect));
    const p = p0.map((v, i) => t[i] + (v - t[i]) * back);
    void c.setLookAt(p[0], p[1], p[2], t[0], t[1], t[2], !reducedMotion);
  }, [view, viewKey, reducedMotion, aspect]);
  useFrame((_, dt) => {
    if (view === "intro" && !reducedMotion && controls.current && !gesture.current) controls.current.azimuthAngle += dt * 0.06;
  });

  // ---------- Gestures: tap or drag ----------
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.16), []);
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const toWorld = (x: number, y: number) => {
    const r = gl.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, p) ? p : null;
  };

  const handleTap = (id: string) => {
    const L = latest.current;
    const st = L.state;
    const task = currentTask(st);
    const inspectStep = task?.id === "inspect";
    const item = inspectItemFor(id);
    if (inspectStep && item) return L.onInspect(item);
    if (id === "sleeve" && st.sleeve && task?.id.startsWith("observe")) return L.onSleeve();
    if (L.held && L.held !== id) {
      const a = pairAction(L.held, id);
      if (a) {
        const ok = L.act(a);
        if (ok && a.type !== "fillPipette" && a.type !== "drop") L.setHeld(null);
        return;
      }
    }
    const direct = tapAction(st, id);
    if (direct) {
      const ok = L.act(direct);
      if (ok && direct.type === "fillPipette") L.setHeld("pipette");
      return;
    }
    if (TOOLS.has(id) && !(id.startsWith("beaker-") && st.sleeve === id.slice(7))) return L.setHeld(L.held === id ? null : id);
    if (item) return L.onInspect(item);
  };

  const dropAt = (tool: string, p: THREE.Vector3 | null) => {
    const L = latest.current;
    if (!p) return;
    const targets = tool.startsWith("bottle-") ? ["beaker-control", "beaker-positive", "beaker-test"] : tool === "pipette" ? ["tube-1", "tube-2", "tube-3", "tube-4", "tube-5", "tube-6", "beaker-control", "beaker-positive", "beaker-test"] : ["sleeve", "waste"];
    let best: string | null = null;
    let bestD = 0.13;
    for (const t of targets) {
      if (t === tool) continue;
      const w = where(L.state, t);
      const d = Math.hypot(w[0] - p.x, w[2] - p.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (!best) {
      L.setHeld(null);
      return;
    }
    const a = pairAction(tool, best)!;
    const ok = L.act(a);
    if (ok && tool === "pipette" && (a.type === "fillPipette" || a.type === "drop")) L.setHeld("pipette");
    else L.setHeld(null);
  };

  useEffect(() => {
    const el = gl.domElement;
    const move = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g) return;
      if (!g.dragging && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 7 && TOOLS.has(g.id) && !(g.id.startsWith("beaker-") && latest.current.state.sleeve === g.id.slice(7)) && latest.current.state.lidOpen) {
        g.dragging = true;
        latest.current.setHeld(g.id);
      }
      if (g.dragging) {
        const p = toWorld(e.clientX, e.clientY);
        if (p) motion.current.drag = { id: g.id, point: new THREE.Vector3(p.x, g.id === "pipette" ? 0.2 : 0.16, p.z) };
      }
    };
    const up = (e: PointerEvent) => {
      const g = gesture.current;
      gesture.current = null;
      if (controls.current) controls.current.enabled = true;
      if (!g) return;
      if (g.dragging) {
        motion.current.drag = null;
        dropAt(g.id, toWorld(e.clientX, e.clientY));
      } else handleTap(g.id);
    };
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handlers read the latest props through `latest`
  }, [gl, camera]);

  const down = (id: string) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (controls.current) controls.current.enabled = false;
    gesture.current = { id, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, dragging: false };
  };
  const over = (id: string) => () => {
    setHover(id);
    latest.current.onHover(nameOf(id));
  };
  const out = () => {
    setHover(null);
    latest.current.onHover(null);
  };
  const bind = (id: string) => ({
    onPointerDown: down(id),
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      over(id)();
    },
    onPointerOut: out,
  });

  // ---------- What to draw ----------
  const task = currentTask(s);
  const targets = new Set(task?.targets ?? []);
  const level = (b: BeakerId) => (s.beakers[b].a ? 0.42 : 0) + (s.beakers[b].b ? 0.42 : 0) + s.beakers[b].drops * 0.035;
  const inSleeve = s.sleeve ? s.beakers[s.sleeve] : null;
  const glow = inSleeve && (observing || s.observed) ? glowOf(inSleeve, s.room) : 0;
  const wasteLevel = Math.min(0.95, TASKS.slice(0, s.task).filter((t) => t.id.startsWith("empty-")).length * 0.17);
  const openTube = task?.targets.find((t) => t.startsWith("tube-"));
  // No rings while looking into the sleeve: up close they read as stray light, and there is nothing to pick there.
  const showRings = (s.lidOpen || task?.id === "open") && view !== "observe";

  return (
    <MotionCtx.Provider value={motion}>
      <Lighting room={s.room} observing={observing} quality={quality} />
      <Room quality={quality} />

      {/* kit box */}
      <group position={KIT} {...bind("lid")}>
        <LidAnimator open={s.lidOpen} reduced={reducedMotion} glow={!s.lidOpen && (hover === "lid" || emphasis)} />
      </group>

      {/* kit contents */}
      <Movable id="rack" kit rest={REST.rack} held={false} onDown={down("rack")} onOver={over("rack")} onOut={out}>
        <Rack>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <group key={n} position={[(n - 3.5) * 0.072, 0.004, 0]} {...bind(`tube-${n}`)}>
              <SampleTube n={n} quality={quality} pipetteIn={openTube === `tube-${n}`} />
            </group>
          ))}
        </Rack>
      </Movable>
      {(["A", "B"] as const).map((b) => (
        <Movable key={b} id={`bottle-${b}`} kit rest={REST[`bottle-${b}`]} held={held === `bottle-${b}`} onDown={down(`bottle-${b}`)} onOver={over(`bottle-${b}`)} onOut={out}>
          <SolutionBottle which={b} />
        </Movable>
      ))}
      {(["control", "positive", "test"] as BeakerId[]).map((b) => (
        <Movable key={b} id={`beaker-${b}`} kit rest={where(s, `beaker-${b}`)} held={held === `beaker-${b}`} onDown={down(`beaker-${b}`)} onOver={over(`beaker-${b}`)} onOut={out}>
          <BeakerModel label={b.toUpperCase()} level={level(b)} glow={s.sleeve === b ? glow : 0} quality={quality} />
        </Movable>
      ))}
      <Movable id="pipette" kit rest={REST.pipette} held={held === "pipette"} onDown={down("pipette")} onOver={over("pipette")} onOut={out}>
        <PipetteModel quality={quality} loaded={s.pipette !== null} />
      </Movable>
      <Movable id="gloves" kit rest={REST.gloves} held={false} onDown={down("gloves")} onOver={over("gloves")} onOut={out}>
        <group visible={!s.gloves}>
          <GlovesModel />
        </group>
      </Movable>
      <Movable id="manual" kit rest={REST.manual} held={false} onDown={down("manual")} onOver={over("manual")} onOut={out}>
        <group rotation={[0, -0.35, 0]}>
          <ManualModel />
        </group>
      </Movable>
      <Movable id="sleeve" kit rest={REST.sleeve} held={false} onDown={down("sleeve")} onOver={over("sleeve")} onOut={out}>
        <SleeveModel />
      </Movable>
      <GlowLight glow={glow} />

      {/* classroom things, on the bench from the start */}
      <group position={REST.goggles} rotation={[0, 0.3, 0]} visible={!s.goggles} {...bind("goggles")}>
        <GogglesModel quality={quality} />
      </group>
      <group position={WASTE} {...bind("waste")}>
        <BeakerModel label="WASTE" level={wasteLevel} quality={quality} waste tint="#dfe8f3" />
      </group>
      <group position={SWITCH} {...bind("switch")}>
        <LightSwitch on={s.room !== "dark"} />
      </group>

      {/* "this is what to use next" */}
      {showRings &&
        [...targets].map((t) => {
          if (t === "lid") return <Ring key={t} at={[KIT[0], 0, KIT[2]]} r={0.5} strong={emphasis} />;
          if (t === "switch") return <Ring key={t} at={SWITCH} r={0.085} strong={emphasis} vertical />;
          const w = where(s, t);
          const r = t === "sleeve" ? 0.22 : t === "rack" ? 0.27 : t.startsWith("tube-") ? 0.026 : t === "waste" ? 0.075 : t === "goggles" || t === "gloves" ? 0.1 : 0.06;
          return <Ring key={t} at={w} r={r} strong={emphasis} />;
        })}
      {held && <Ring at={where(s, held)} r={0.07} strong />}

      <Effects />
      {quality === "high" && <Sparkles count={40} scale={[3.4, 0.9, 0.35]} position={[0, 0.95, -0.78]} size={0.9} speed={0.15} opacity={0.18} color="#9fd8ff" />}
      <ContactShadows position={[0, 0.0005, 0.05]} scale={[4.2, 1.4]} resolution={quality === "high" ? 1024 : 512} blur={2.4} opacity={0.55} far={0.6} frames={quality === "high" ? Infinity : 40} color="#000814" />
      <Environment resolution={quality === "high" ? 256 : 64} frames={1}>
        <Lightformer form="rect" intensity={2.2} position={[0, 2.2, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[5, 1.2, 1]} color="#e9f2ff" />
        <Lightformer form="rect" intensity={1.2} position={[-2.5, 1, 1]} rotation={[0, Math.PI / 2, 0]} scale={[3, 1, 1]} color="#9fc6ff" />
        <Lightformer form="rect" intensity={0.8} position={[2.5, 1, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[3, 1, 1]} color="#7ee6ff" />
        <Lightformer form="ring" intensity={0.6} position={[0, 0.5, 3]} scale={1.4} color="#ffffff" />
      </Environment>

      <CameraControls ref={controls} makeDefault minDistance={0.28} maxDistance={3.4} minPolarAngle={0.25} maxPolarAngle={1.5} minAzimuthAngle={-1.15} maxAzimuthAngle={1.15} smoothTime={reducedMotion ? 0 : 0.55} dollyToCursor />
    </MotionCtx.Provider>
  );
}

/** Swings the kit lid open over about a second, after which the contents start flying out. */
function LidAnimator({ open, reduced, glow }: { open: boolean; reduced: boolean; glow: boolean }) {
  const [t, setT] = useState(open ? 1 : 0);
  const v = useRef(open ? 1 : 0);
  useFrame((_, dt) => {
    const target = open ? 1 : 0;
    if (Math.abs(v.current - target) < 0.001) return;
    v.current = reduced ? target : v.current + (target - v.current) * (1 - Math.exp(-dt * 3.2));
    setT(v.current);
  });
  return <KitBox open={t} glowLid={glow} />;
}

export default function Scene(props: SceneProps) {
  const high = props.quality === "high";
  return (
    <Canvas
      shadows={high ? "soft" : false}
      dpr={high ? [1, 1.75] : [1, 1]}
      gl={{ antialias: high, powerPreference: "high-performance" }}
      camera={{ position: VIEWS.intro[0], fov: 38, near: 0.02, far: 30 }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.15;
        scene.background = new THREE.Color("#050b18");
        scene.fog = new THREE.Fog("#050b18", 3.5, 9);
      }}
    >
      <Suspense fallback={null}>
        <Lab {...props} />
      </Suspense>
    </Canvas>
  );
}
