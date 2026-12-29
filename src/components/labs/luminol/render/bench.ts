/*
 * The Luminol bench as a three.js scene, used ONLY to pre-render the lab's images (scripts/labs/render-luminol.mjs).
 * Nothing here ships to students: the lab plays the rendered images in 2D, so a Chromebook never runs WebGL.
 *
 * Everything in the kit (Field Manual pp. 13-14) is laid out "left to right in the order you use it" (Fig. 3), on a
 * black epoxy lab bench at night, with the unit's evidence wall behind. Units are meters; the bench top is y = 0.
 *
 * Objects that change during the lab (beakers, sleeve, pipettes, the kit lid, goggles, gloves, coat) are separate
 * "sprites": each one is rendered alone, with its own shadow, on a transparent background, from the same camera, so
 * the 2D stage can stack them over the bench plate exactly where they belong.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const W = 2560;
export const H = 1440;

// ---------- Canvas textures ----------

type Line = { text: string; size: number; weight?: number; color?: string; font?: "mono" | "sans" | "marker"; gap?: number; align?: CanvasTextAlign };
const FONTS = {
  mono: "'JetBrains Mono', 'IBM Plex Mono', ui-monospace, Menlo, monospace",
  sans: "'Helvetica Neue', Arial, sans-serif",
  marker: "'Marker Felt', 'Chalkboard SE', 'Comic Sans MS', cursive",
};

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

function text(g: CanvasRenderingContext2D, lines: Line[], x: number, y: number, w: number) {
  let yy = y;
  for (const l of lines) {
    g.fillStyle = l.color ?? "#10181c";
    g.font = `${l.weight ?? 700} ${l.size}px ${FONTS[l.font ?? "sans"]}`;
    g.textAlign = l.align ?? "left";
    g.textBaseline = "top";
    g.fillText(l.text, l.align === "center" ? x + w / 2 : x, yy, w);
    yy += l.size * 1.2 + (l.gap ?? 0);
  }
}

function label(w: number, h: number, bg: string, lines: Line[], opts: { stripe?: string; hazard?: boolean; pad?: number } = {}) {
  return canvas(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const pad = opts.pad ?? w * 0.06;
    if (opts.stripe) {
      g.fillStyle = opts.stripe;
      g.fillRect(0, 0, w, h * 0.16);
    }
    text(g, lines, pad, opts.stripe ? h * 0.24 : pad, w - pad * 2);
    if (opts.hazard) {
      const s = h * 0.26;
      const cx = w - pad - s / 2;
      const cy = h - pad - s / 2;
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.PI / 4);
      g.fillStyle = "#fff";
      g.strokeStyle = "#d4202a";
      g.lineWidth = s * 0.09;
      g.fillRect(-s / 2.9, -s / 2.9, s / 1.45, s / 1.45);
      g.strokeRect(-s / 2.9, -s / 2.9, s / 1.45, s / 1.45);
      g.restore();
      g.fillStyle = "#111";
      g.font = `900 ${s * 0.5}px ${FONTS.sans}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("!", cx, cy + s * 0.02);
    }
  });
}

/** Black epoxy resin bench top: near-black, faint mottling, a few old scratches. */
function benchTexture() {
  return canvas(2048, 1024, (g) => {
    g.fillStyle = "#15191b";
    g.fillRect(0, 0, 2048, 1024);
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * 2048;
      const y = Math.random() * 1024;
      const r = 0.6 + Math.random() * 2.2;
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + Math.random() * 0.04})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = "rgba(255,255,255,0.035)";
    g.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * 2048;
      const y = Math.random() * 1024;
      const a = Math.random() * Math.PI;
      const l = 20 + Math.random() * 140;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  });
}

function roughnessNoise() {
  const t = canvas(512, 512, (g) => {
    g.fillStyle = "#7a7a7a";
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},0.06)`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 10, 2 + Math.random() * 10);
    }
  });
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** The back wall: painted block wall in deep teal-grey, with the unit's sign and the evidence board. */
function wallTexture() {
  return canvas(4096, 1536, (g) => {
    g.fillStyle = "#1d2a2d";
    g.fillRect(0, 0, 4096, 1536);
    // block courses
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 5;
    for (let y = 0; y < 1536; y += 128) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(4096, y);
      g.stroke();
      for (let x = (y / 128) % 2 ? 0 : 256; x < 4096; x += 512) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 128);
        g.stroke();
      }
    }
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
      g.fillRect(Math.random() * 4096, Math.random() * 1536, 3, 3);
    }
  });
}

function signTexture() {
  return canvas(1600, 260, (g) => {
    g.fillStyle = "#0f4c52";
    g.fillRect(0, 0, 1600, 260);
    g.strokeStyle = "#e9f2ee";
    g.lineWidth = 6;
    g.strokeRect(18, 18, 1564, 224);
    text(g, [{ text: "FORENSIC CHEMISTRY UNIT", size: 96, weight: 800, color: "#f2f6f1", font: "mono", align: "center", gap: 6 }, { text: "AUTHORISED STAFF ONLY · LMN-2026", size: 44, weight: 600, color: "#9fd2cc", font: "mono", align: "center" }], 0, 38, 1600);
  });
}

/** The evidence board from p. 48: three faces, two swabs, one timeline. */
function boardTexture() {
  return canvas(2000, 1200, (g) => {
    g.fillStyle = "#8b6a45";
    g.fillRect(0, 0, 2000, 1200);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "60,40,20" : "200,160,110"},0.18)`;
      g.fillRect(Math.random() * 2000, Math.random() * 1200, 3, 3);
    }
    g.strokeStyle = "#3b2a18";
    g.lineWidth = 40;
    g.strokeRect(0, 0, 2000, 1200);
    const card = (x: number, y: number, w: number, h: number, title: string, sub: string, rot: number, face?: string) => {
      g.save();
      g.translate(x + w / 2, y + h / 2);
      g.rotate(rot);
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = 18;
      g.shadowOffsetY = 8;
      g.fillStyle = "#f4f1e8";
      g.fillRect(-w / 2, -h / 2, w, h);
      g.shadowColor = "transparent";
      if (face) {
        g.fillStyle = "#c9d3d0";
        g.fillRect(-w / 2 + 22, -h / 2 + 22, w - 44, h * 0.6);
        g.fillStyle = face;
        g.beginPath();
        g.arc(0, -h / 2 + 22 + h * 0.24, w * 0.17, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.ellipse(0, -h / 2 + 22 + h * 0.6, w * 0.32, h * 0.2, 0, Math.PI, 0);
        g.fill();
      }
      text(g, [{ text: title, size: 46, weight: 800, font: "mono", align: "center" }, { text: sub, size: 30, weight: 600, color: "#2f7f86", font: "mono", align: "center" }], -w / 2, face ? h / 2 - 120 : -h / 2 + 40, w);
      g.fillStyle = "#c62f2f";
      g.beginPath();
      g.arc(0, -h / 2 + 14, 14, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    card(140, 110, 360, 470, "DANA", "POI-01", -0.04, "#5a4a3e");
    card(620, 90, 360, 470, "THEO", "POI-02", 0.03, "#3d3530");
    card(1100, 120, 360, 470, "PRIYA", "POI-03", -0.02, "#2a2320");
    card(1560, 170, 330, 260, "SWAB 2", "MOP WATER", 0.05);
    card(1560, 520, 330, 260, "SWAB 3", "STAFF DOOR", -0.04);
    // timeline strip
    g.fillStyle = "#f4f1e8";
    g.fillRect(140, 820, 1320, 210);
    text(g, [{ text: "10:00   11:00   11:30   2:14   6:14", size: 64, weight: 700, font: "mono", align: "center" }], 140, 880, 1320);
    // string
    g.strokeStyle = "#c62f2f";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(800, 120);
    g.lineTo(1720, 190);
    g.moveTo(800, 120);
    g.lineTo(1720, 540);
    g.moveTo(1720, 540);
    g.lineTo(560, 830);
    g.stroke();
    text(g, [{ text: "WHO FITS?", size: 70, weight: 800, color: "#1b1b1b", font: "marker", align: "center" }], 1500, 980, 460);
  });
}

function clockTexture() {
  return canvas(512, 512, (g) => {
    g.fillStyle = "#f4f2ec";
    g.beginPath();
    g.arc(256, 256, 250, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#111";
    g.lineWidth = 18;
    g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.lineWidth = i % 3 ? 6 : 12;
      g.beginPath();
      g.moveTo(256 + Math.sin(a) * 200, 256 - Math.cos(a) * 200);
      g.lineTo(256 + Math.sin(a) * 228, 256 - Math.cos(a) * 228);
      g.stroke();
    }
    // 7:50
    const hand = (a: number, l: number, w: number) => {
      g.lineWidth = w;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(256, 256);
      g.lineTo(256 + Math.sin(a) * l, 256 - Math.cos(a) * l);
      g.stroke();
    };
    hand(((7 + 50 / 60) / 12) * Math.PI * 2, 120, 16);
    hand((50 / 60) * Math.PI * 2, 185, 10);
  });
}

// ---------- Materials ----------

let env: THREE.Texture | null = null;
function glass(tint = "#ffffff", opacity = 0.16) {
  return new THREE.MeshPhysicalMaterial({ color: tint, transparent: true, opacity, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, specularIntensity: 1, side: THREE.DoubleSide, depthWrite: false });
}
const plastic = (color: string, roughness = 0.4, extra: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.3, clearcoatRoughness: 0.4, ...extra });

const v2 = (x: number, y: number) => new THREE.Vector2(x, y);
/** A lathe with real wall thickness, so transparent glass reads denser at its edges, like real glass does. */
function thickLathe(outer: THREE.Vector2[], wall: number, segments = 96) {
  const inner = [...outer].reverse().map((p) => v2(Math.max(0, p.x - wall), Math.max(wall, p.y)));
  return new THREE.LatheGeometry([...outer, ...inner], segments);
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T {
  o.position.set(x, y, z);
  o.rotation.y = ry;
  return o;
}

// ---------- Objects ----------

/** A 100 mL glass beaker with a spout, white graduations and a frosted patch with C or T in marker. */
function beaker(letter: "C" | "T") {
  const g = new THREE.Group();
  const R = 0.026;
  const Hh = 0.072;
  const outer = [v2(0, 0), v2(R - 0.003, 0), v2(R, 0.003), v2(R, Hh - 0.004), v2(R + 0.0035, Hh)];
  g.add(mesh(thickLathe(outer, 0.0012), glass("#f4fbff", 0.2), false));
  // spout: a small lip
  const spout = mesh(new THREE.TorusGeometry(0.006, 0.0012, 8, 16, Math.PI), glass("#f4fbff", 0.3), false);
  spout.position.set(0, Hh, R + 0.002);
  spout.rotation.set(Math.PI / 2, 0, 0);
  g.add(spout);
  // graduations + frosted patch, printed on a transparent band facing the camera
  const band = canvas(1024, 512, (c) => {
    c.clearRect(0, 0, 1024, 512);
    c.fillStyle = "rgba(255,255,255,0.86)";
    c.fillRect(560, 140, 300, 230);
    c.strokeStyle = "rgba(255,255,255,0.95)";
    c.fillStyle = "rgba(255,255,255,0.95)";
    c.lineWidth = 7;
    c.font = `700 40px ${FONTS.sans}`;
    for (let i = 1; i <= 5; i++) {
      const y = 492 - i * 82;
      c.beginPath();
      c.moveTo(330, y);
      c.lineTo(i % 2 ? 400 : 440, y);
      c.stroke();
      if (i % 2 === 0 || i === 5) c.fillText(`${i * 20}`, 450, y - 22);
    }
    c.fillStyle = "#121a1e";
    c.font = `900 220px ${FONTS.sans}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(letter, 710, 262);
  });
  const bandMesh = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0004, R + 0.0004, Hh - 0.006, 64, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ map: band, transparent: true, roughness: 0.7, depthWrite: false, side: THREE.FrontSide }));
  bandMesh.position.y = Hh / 2;
  g.add(bandMesh);
  g.userData.liquid = { r: R - 0.0014, maxH: Hh * 0.86 };
  return g;
}

/** The clear liquid (or the glowing liquid, for the glow pass) inside a beaker. */
function liquid(r: number, h: number, mat: THREE.Material) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64), mat);
  body.position.y = h / 2 + 0.0012;
  g.add(body);
  // meniscus ring
  const men = new THREE.Mesh(new THREE.TorusGeometry(r - 0.0006, 0.0008, 8, 64), mat);
  men.rotation.x = Math.PI / 2;
  men.position.y = h + 0.0012;
  g.add(men);
  return g;
}

/** A reagent bottle: white HDPE with a coloured cap and a big, readable label. */
function bottle(name: string, sub: string, qty: string, cap: string, stripe: string) {
  const g = new THREE.Group();
  const R = 0.019;
  const prof = [v2(0, 0), v2(R - 0.002, 0), v2(R, 0.003), v2(R, 0.062), v2(R - 0.004, 0.072), v2(0.008, 0.078), v2(0.008, 0.086), v2(0, 0.086)];
  g.add(mesh(new THREE.LatheGeometry(prof, 64), plastic("#eef0ec", 0.5)));
  const tex = label(1000, 560, "#fbfaf5", [
    { text: name, size: 150, weight: 900, gap: 6, align: "center" },
    { text: sub, size: 64, weight: 700, color: "#3d4a4f", gap: 14, align: "center" },
    { text: qty, size: 70, weight: 800, color: "#2f7f86", font: "mono", align: "center" },
  ], { stripe, pad: 40 });
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0003, R + 0.0003, 0.044, 64, 1, true, -1.05, 2.1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
  lab.position.y = 0.033;
  g.add(lab);
  const c = mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.016, 48), plastic(cap, 0.35));
  c.position.y = 0.094;
  g.add(c);
  for (let i = 0; i < 24; i++) {
    const rib = mesh(new THREE.BoxGeometry(0.0012, 0.014, 0.0012), plastic(cap, 0.35), false);
    const a = (i / 24) * Math.PI * 2;
    rib.position.set(Math.cos(a) * 0.0108, 0.094, Math.sin(a) * 0.0108);
    g.add(rib);
  }
  return g;
}

/** The copper sulfate dropper bottle: blue-tinted glass, a black dropper cap with a rubber bulb. */
function copperBottle(capped = true) {
  const g = new THREE.Group();
  const R = 0.015;
  const prof = [v2(0, 0), v2(R - 0.002, 0), v2(R, 0.003), v2(R, 0.045), v2(R - 0.006, 0.054), v2(0.007, 0.057), v2(0.007, 0.062), v2(0, 0.062)];
  g.add(mesh(new THREE.LatheGeometry(prof, 64), new THREE.MeshPhysicalMaterial({ color: "#2f7fc0", roughness: 0.08, transparent: true, opacity: 0.72, clearcoat: 1, envMapIntensity: 2 })));
  const fill = mesh(new THREE.CylinderGeometry(R - 0.002, R - 0.002, 0.032, 48), new THREE.MeshPhysicalMaterial({ color: "#1d8fd6", roughness: 0.1, transparent: true, opacity: 0.7 }), false);
  fill.position.y = 0.018;
  g.add(fill);
  const tex = label(1000, 520, "#fbfaf5", [
    { text: "COPPER", size: 150, weight: 900, gap: 4, align: "center" },
    { text: "CuSO4 · DROPS", size: 74, weight: 800, color: "#1d6fae", font: "mono", gap: 8, align: "center" },
    { text: "BEAKER 1 ONLY", size: 66, weight: 800, color: "#b42318", font: "mono", align: "center" },
  ], { stripe: "#1d6fae", pad: 40 });
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0003, R + 0.0003, 0.032, 64, 1, true, -1.05, 2.1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
  lab.position.y = 0.023;
  g.add(lab);
  const collar = mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.012, 32), plastic("#151515", 0.4));
  collar.position.y = 0.066;
  g.add(collar);
  if (capped) {
    const bulb = mesh(new THREE.SphereGeometry(0.0085, 32, 20), plastic("#1b1b1b", 0.55));
    bulb.scale.set(1, 1.5, 1);
    bulb.position.y = 0.083;
    g.add(bulb);
  }
  return g;
}

/** A plastic transfer pipette with a coloured tape flag: A (teal) or B (orange). Lies on the bench, tip towards +x. */
function pipette(letter: "A" | "B") {
  const g = new THREE.Group();
  const col = letter === "A" ? "#1f8a8a" : "#e07a1f";
  const pe = new THREE.MeshPhysicalMaterial({ color: "#f3f6f4", roughness: 0.35, transparent: true, opacity: 0.78, clearcoat: 0.5 });
  const stem = mesh(new THREE.CylinderGeometry(0.0028, 0.0011, 0.09, 24), pe);
  stem.rotation.z = Math.PI / 2;
  stem.position.x = 0.045;
  g.add(stem);
  const bulb = mesh(new THREE.CapsuleGeometry(0.0072, 0.03, 8, 24), pe);
  bulb.rotation.z = Math.PI / 2;
  bulb.position.x = -0.022;
  g.add(bulb);
  for (let i = 0; i < 6; i++) {
    const tick = mesh(new THREE.TorusGeometry(0.0029, 0.0003, 6, 24), new THREE.MeshBasicMaterial({ color: "#555" }), false);
    tick.rotation.y = Math.PI / 2;
    tick.position.x = 0.012 + i * 0.006;
    g.add(tick);
  }
  const flag = new THREE.Group();
  const tape = label(420, 300, col, [{ text: letter, size: 230, weight: 900, color: "#ffffff", align: "center" }], { pad: 10 });
  const f = mesh(new THREE.BoxGeometry(0.022, 0.0006, 0.016), new THREE.MeshStandardMaterial({ map: tape, roughness: 0.6 }));
  f.position.set(0, 0.0032, 0.011);
  flag.add(f);
  const wrap = mesh(new THREE.CylinderGeometry(0.0031, 0.0031, 0.008, 24), plastic(col, 0.5));
  wrap.rotation.z = Math.PI / 2;
  flag.add(wrap);
  flag.position.x = 0.004;
  g.add(flag);
  g.position.y = 0.0075;
  return g;
}

/** The sealed 6-well plate: clear plastic, two rows of three, numbers printed beside each well, foil peeled back. */
export const WELL_XZ: [number, number][] = [
  [-0.04, -0.019],
  [0, -0.019],
  [0.04, -0.019],
  [-0.04, 0.019],
  [0, 0.019],
  [0.04, 0.019],
];
function wellPlate() {
  const g = new THREE.Group();
  const clear = new THREE.MeshPhysicalMaterial({ color: "#eef5f7", roughness: 0.08, transparent: true, opacity: 0.38, clearcoat: 1, envMapIntensity: 2, depthWrite: false });
  const base = mesh(new RoundedBoxGeometry(0.128, 0.014, 0.086, 3, 0.004), clear);
  base.position.y = 0.007;
  g.add(base);
  const top = label(1280, 860, "rgba(0,0,0,0)", []);
  const ctx = (top.image as HTMLCanvasElement).getContext("2d")!;
  ctx.clearRect(0, 0, 1280, 860);
  ctx.fillStyle = "#10181c";
  ctx.font = `900 92px ${FONTS.mono}`;
  WELL_XZ.forEach(([x, z], i) => {
    const px = 640 + (x / 0.128) * 1280 - 190;
    const pz = 430 + (z / 0.086) * 860 - 120;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(px - 34, pz - 50, 92, 104);
    ctx.fillStyle = "#10181c";
    ctx.fillText(String(i + 1), px - 14, pz + 32);
  });
  top.needsUpdate = true;
  const print = new THREE.Mesh(new THREE.PlaneGeometry(0.128, 0.086), new THREE.MeshBasicMaterial({ map: top, transparent: true, depthWrite: false }));
  print.rotation.x = -Math.PI / 2;
  print.position.y = 0.0142;
  g.add(print);
  for (const [x, z] of WELL_XZ) {
    const well = mesh(new THREE.CylinderGeometry(0.0155, 0.0145, 0.012, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: "#dfeaee", roughness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }), false);
    well.position.set(x, 0.008, z);
    g.add(well);
    const liq = mesh(new THREE.CylinderGeometry(0.0143, 0.0143, 0.006, 48), new THREE.MeshPhysicalMaterial({ color: "#e9eadc", roughness: 0.05, transparent: true, opacity: 0.55 }), false);
    liq.position.set(x, 0.0055, z);
    g.add(liq);
  }
  // foil seal peeled back over the far edge
  const foil = canvas(1024, 420, (c) => {
    const gr = c.createLinearGradient(0, 0, 1024, 420);
    gr.addColorStop(0, "#d9dcdc");
    gr.addColorStop(0.5, "#f7f8f7");
    gr.addColorStop(1, "#c5c9ca");
    c.fillStyle = gr;
    c.fillRect(0, 0, 1024, 420);
    text(c, [{ text: "SEALED · LMN-2026", size: 74, weight: 800, color: "#2f7f86", font: "mono", align: "center", gap: 10 }, { text: "SWABS 1-6 · GALLERY 3", size: 54, weight: 700, color: "#3d4a4f", font: "mono", align: "center" }], 0, 110, 1024);
  });
  const f = mesh(new THREE.PlaneGeometry(0.128, 0.05), new THREE.MeshStandardMaterial({ map: foil, roughness: 0.25, metalness: 0.6, side: THREE.DoubleSide }), true);
  f.position.set(0, 0.03, -0.058);
  f.rotation.x = -0.55;
  g.add(f);
  return g;
}

/**
 * Chemical splash goggles, standing on the bench facing you: a wraparound clear lens in a broad soft frame, four
 * vent caps along the top, a nose cut-out, and a flat elastic strap folded behind.
 */
function goggles() {
  const g = new THREE.Group();
  const R = 0.07;
  const lensH = 0.05;
  const sweep = 2.3;
  const a0 = -sweep / 2;
  // The lens: a curved band, facing +z (towards the camera), with a nose notch cut from the bottom edge.
  const lensShape = new THREE.Shape();
  const n = 80;
  const edge = (i: number, top: boolean) => {
    const t = i / n;
    const a = a0 + t * sweep;
    const mid = Math.abs(t - 0.5);
    const nose = !top && mid < 0.11 ? Math.cos((mid / 0.11) * (Math.PI / 2)) * 0.022 : 0;
    const shoulder = top ? -Math.pow(mid * 2, 3) * 0.006 : Math.pow(mid * 2, 3) * 0.008;
    return [a, (top ? lensH / 2 : -lensH / 2 + nose) + shoulder] as const;
  };
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const [a, yt] = edge(i, true);
    const [, yb] = edge(i, false);
    for (const y of [yb, yt]) {
      pos.push(Math.sin(a) * R, y, Math.cos(a) * R);
      uv.push(i / n, y > 0 ? 1 : 0);
    }
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  void lensShape;
  const lensGeo = new THREE.BufferGeometry();
  lensGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  lensGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  lensGeo.setIndex(idx);
  lensGeo.computeVertexNormals();
  g.add(mesh(lensGeo, new THREE.MeshPhysicalMaterial({ color: "#dff3f8", transparent: true, opacity: 0.3, roughness: 0.02, clearcoat: 1, envMapIntensity: 3, side: THREE.DoubleSide, depthWrite: false }), false));
  // The frame: a broad soft rim following the lens edge all the way round.
  const frameMat = plastic("#24464b", 0.6, { sheen: 0.5, sheenColor: new THREE.Color("#79b5b0") });
  const ring: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const [a, y] = edge(i, true);
    ring.push(new THREE.Vector3(Math.sin(a) * (R + 0.004), y, Math.cos(a) * (R + 0.004)));
  }
  for (let i = n; i >= 0; i--) {
    const [a, y] = edge(i, false);
    ring.push(new THREE.Vector3(Math.sin(a) * (R + 0.004), y, Math.cos(a) * (R + 0.004)));
  }
  const curve = new THREE.CatmullRomCurve3(ring, true, "centripetal", 0.2);
  const rim = mesh(new THREE.TubeGeometry(curve, 500, 0.0075, 20, true), frameMat);
  rim.scale.set(1, 1, 1);
  g.add(rim);
  // A second, wider skirt behind the rim: the soft part that seals against the face.
  const skirt = mesh(new THREE.TubeGeometry(curve, 500, 0.0105, 20, true), plastic("#1a3236", 0.75));
  skirt.scale.set(0.9, 0.96, 0.9);
  g.add(skirt);
  // Four vent caps along the top edge.
  for (const t of [0.16, 0.36, 0.64, 0.84]) {
    const [a, y] = edge(Math.round(t * n), true);
    const vent = mesh(new RoundedBoxGeometry(0.014, 0.008, 0.008, 2, 0.003), frameMat);
    vent.position.set(Math.sin(a) * (R + 0.006), y - 0.008, Math.cos(a) * (R + 0.006));
    vent.rotation.y = a;
    g.add(vent);
  }
  // Strap clips at each side, and the flat strap folded flat behind.
  for (const side of [-1, 1]) {
    const a = side * (sweep / 2);
    const clip = mesh(new RoundedBoxGeometry(0.008, 0.022, 0.014, 2, 0.003), frameMat);
    clip.position.set(Math.sin(a) * (R + 0.008), 0, Math.cos(a) * (R + 0.008));
    clip.rotation.y = a;
    g.add(clip);
  }
  const strapPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = sweep / 2 + (i / 40) * (Math.PI * 2 - sweep);
    strapPts.push(new THREE.Vector3(Math.sin(a) * (R + 0.008), -0.004, Math.cos(a) * (R * 0.55) - 0.01));
  }
  const strap = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 120, 0.0035, 6, false), plastic("#101c1e", 0.85));
  strap.scale.y = 3.4;
  g.add(strap);
  // Stand it on its bottom edge, tipped back a little, facing the viewer.
  g.position.y = lensH / 2 + 0.006;
  g.rotation.x = -0.32;
  const outer = new THREE.Group();
  outer.add(g);
  return outer;
}

/** A pair of purple nitrile gloves lying flat. */
function gloves() {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({ color: "#4f56c9", roughness: 0.6, sheen: 0.6, sheenColor: new THREE.Color("#9aa3ff"), clearcoat: 0.1 });
  const hand = (flip: number) => {
    const h = new THREE.Group();
    const palm = mesh(new RoundedBoxGeometry(0.07, 0.012, 0.085, 4, 0.006), mat);
    palm.position.y = 0.006;
    h.add(palm);
    [-0.025, -0.008, 0.009, 0.026].forEach((fx, i) => {
      const f = mesh(new THREE.CapsuleGeometry(0.0072, [0.034, 0.04, 0.038, 0.03][i], 6, 16), mat);
      f.rotation.x = Math.PI / 2;
      f.rotation.z = (fx * 2.2) * flip;
      f.position.set(fx * flip, 0.006, -0.064 - [0.0, 0.004, 0.003, -0.004][i]);
      h.add(f);
    });
    const thumb = mesh(new THREE.CapsuleGeometry(0.0078, 0.03, 6, 16), mat);
    thumb.rotation.set(Math.PI / 2, 0, -0.9 * flip);
    thumb.position.set(0.045 * flip, 0.006, -0.008);
    h.add(thumb);
    const cuff = mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.05, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: "#454bb5", roughness: 0.6, side: THREE.DoubleSide }));
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1, 1, 0.3);
    cuff.position.set(0, 0.006, 0.065);
    h.add(cuff);
    return h;
  };
  g.add(at(hand(-1), -0.045, 0, 0, 0.25));
  g.add(at(hand(1), 0.05, 0.004, 0.01, -0.15));
  g.scale.setScalar(0.82);
  return g;
}

/** A folded white lab coat with the unit's patch. */
function coat() {
  const g = new THREE.Group();
  const cloth = new THREE.MeshPhysicalMaterial({ color: "#f2f3ef", roughness: 0.85, sheen: 0.5, sheenColor: new THREE.Color("#ffffff") });
  for (let i = 0; i < 3; i++) {
    const layer = mesh(new RoundedBoxGeometry(0.2 - i * 0.004, 0.014, 0.15 - i * 0.003, 4, 0.006), cloth);
    layer.position.y = 0.007 + i * 0.012;
    layer.rotation.y = (i - 1) * 0.015;
    g.add(layer);
  }
  const collar = mesh(new THREE.TorusGeometry(0.035, 0.007, 12, 40, Math.PI), cloth);
  collar.rotation.x = -Math.PI / 2;
  collar.position.set(0, 0.043, -0.04);
  g.add(collar);
  const patchTex = label(600, 300, "#0f4c52", [{ text: "FCU", size: 140, weight: 900, color: "#f2f6f1", font: "mono", align: "center" }, { text: "ANALYST", size: 60, weight: 700, color: "#9fd2cc", font: "mono", align: "center" }], { pad: 20 });
  const patch = mesh(new THREE.PlaneGeometry(0.05, 0.025), new THREE.MeshStandardMaterial({ map: patchTex, roughness: 0.7 }), false);
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(0.045, 0.0425, 0.03);
  g.add(patch);
  for (const x of [-0.02, 0.0]) {
    const b = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.002, 16), plastic("#d9d9d2", 0.4));
    b.position.set(x - 0.03, 0.043, 0.035);
    g.add(b);
  }
  return g;
}

/**
 * The blackout box: black card that folds up into an open-sided box. Flat, it lies on the bench; assembled, it stands
 * around a beaker with its front open towards you, so you look straight in at the beaker in the dark.
 */
function darkBox(assembled: boolean) {
  const g = new THREE.Group();
  const card = new THREE.MeshPhysicalMaterial({ color: "#0b0d0e", roughness: 0.85, sheen: 0.3, sheenColor: new THREE.Color("#2a3133"), envMapIntensity: 0.4 });
  const inside = new THREE.MeshStandardMaterial({ color: "#020303", roughness: 1, envMapIntensity: 0 });
  const printTex = label(1200, 300, "#0b0d0e", [{ text: "DARK BOX · LMN-2026", size: 120, weight: 800, color: "#e9f2ee", font: "mono", align: "center" }], { pad: 40 });
  const T = 0.003;
  if (!assembled) {
    // flat pack: the unfolded net, fold lines printed in white
    const net = canvas(1024, 1024, (c) => {
      c.fillStyle = "#0b0d0e";
      c.fillRect(0, 0, 1024, 1024);
      c.strokeStyle = "rgba(233,242,238,0.7)";
      c.lineWidth = 6;
      c.setLineDash([22, 16]);
      for (const x of [300, 724]) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, 1024);
        c.stroke();
      }
      for (const y of [300, 724]) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(1024, y);
        c.stroke();
      }
      c.setLineDash([]);
      text(c, [{ text: "DARK BOX", size: 96, weight: 800, color: "#e9f2ee", font: "mono", align: "center", gap: 10 }, { text: "FOLD · STAND · LOOK IN", size: 44, weight: 700, color: "#9fd2cc", font: "mono", align: "center" }], 300, 430, 424);
    });
    const flat = mesh(new THREE.BoxGeometry(0.2, T, 0.2), [card, card, new THREE.MeshStandardMaterial({ map: net, roughness: 0.85 }), card, card, card] as unknown as THREE.Material);
    flat.position.y = T / 2;
    flat.rotation.y = 0.25;
    g.add(flat);
    return g;
  }
  const Wd = 0.16,
    Ht = 0.14,
    Dp = 0.15;
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), [card, card, card, card, inside, card] as unknown as THREE.Material);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  wall(Wd, Ht, T, 0, Ht / 2, -Dp / 2); // back
  wall(T, Ht, Dp, -Wd / 2, Ht / 2, 0); // left
  wall(T, Ht, Dp, Wd / 2, Ht / 2, 0); // right
  wall(Wd + T, T, Dp, 0, Ht, 0); // roof
  const floor = mesh(new THREE.BoxGeometry(Wd, T, Dp), inside, false);
  floor.position.y = T / 2;
  g.add(floor);
  // lining, so no bench light bounces inside
  for (const [w, h, x, y, z, ry] of [
    [Wd - 0.004, Ht - 0.004, 0, Ht / 2, -Dp / 2 + T, 0],
    [Dp, Ht - 0.004, -Wd / 2 + T, Ht / 2, 0, Math.PI / 2],
    [Dp, Ht - 0.004, Wd / 2 - T, Ht / 2, 0, -Math.PI / 2],
  ] as const) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(w, h), inside);
    l.position.set(x, y, z);
    l.rotation.y = ry;
    g.add(l);
  }
  // a little front flap folded down, and the print on the roof
  const flap = mesh(new THREE.BoxGeometry(Wd, 0.02, T), card);
  flap.position.set(0, Ht - 0.012, Dp / 2);
  flap.rotation.x = 0.5;
  g.add(flap);
  const tag = mesh(new THREE.PlaneGeometry(0.11, 0.0275), new THREE.MeshStandardMaterial({ map: printTex, roughness: 0.8 }), false);
  tag.rotation.x = -Math.PI / 2;
  tag.position.set(0, Ht + T / 2 + 0.0005, 0.01);
  g.add(tag);
  return g;
}

/** The C-Crate kit box: deep teal with "LMN-2026" in marker on the lid. `open` swings the lid back. */
function kitBox(open: boolean) {
  const g = new THREE.Group();
  const Wb = 0.36,
    Hb = 0.075,
    Db = 0.23;
  const shell = plastic("#0f4c52", 0.45, { clearcoat: 0.5 });
  const base = mesh(new RoundedBoxGeometry(Wb, Hb, Db, 4, 0.01), shell);
  base.position.y = Hb / 2;
  g.add(base);
  const foam = mesh(new THREE.BoxGeometry(Wb - 0.02, 0.004, Db - 0.02), new THREE.MeshStandardMaterial({ color: "#1b2224", roughness: 1 }), false);
  foam.position.y = Hb + 0.0005;
  if (open) g.add(foam);
  const side = label(1600, 200, "#0f4c52", [{ text: "CURIOCRATE · C-CRATE STEM KIT · LUMINOL", size: 92, weight: 800, color: "#e9f2ee", font: "mono", align: "center" }], { pad: 40 });
  const s = mesh(new THREE.PlaneGeometry(Wb - 0.04, 0.025), new THREE.MeshStandardMaterial({ map: side, roughness: 0.5 }), false);
  s.position.set(0, Hb / 2, Db / 2 + 0.0008);
  g.add(s);
  const lidTop = canvas(1680, 1080, (c) => {
    c.fillStyle = "#0f4c52";
    c.fillRect(0, 0, 1680, 1080);
    text(c, [{ text: "CURIOCRATE", size: 90, weight: 800, color: "#9fd2cc", font: "mono", gap: 30 }, { text: "LUMINOL", size: 220, weight: 900, color: "#f2f6f1", gap: 0 }, { text: "FIELD KIT", size: 120, weight: 800, color: "#f2f6f1" }], 90, 90, 1500);
    c.save();
    c.translate(1150, 820);
    c.rotate(-0.06);
    c.fillStyle = "#f4f1e8";
    c.fillRect(-380, -110, 760, 220);
    c.fillStyle = "#121a1e";
    c.font = `400 150px ${FONTS.marker}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("LMN-2026", 0, 6);
    c.restore();
  });
  const hinge = new THREE.Group();
  hinge.position.set(0, Hb, -Db / 2);
  const lid = mesh(new RoundedBoxGeometry(Wb + 0.006, 0.018, Db + 0.006, 4, 0.008), shell);
  lid.position.set(0, 0.009, Db / 2);
  hinge.add(lid);
  const top = mesh(new THREE.PlaneGeometry(Wb - 0.02, Db - 0.02), new THREE.MeshPhysicalMaterial({ map: lidTop, roughness: 0.4, clearcoat: 0.6 }), false);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 0.0185, Db / 2);
  hinge.add(top);
  hinge.rotation.x = open ? -1.95 : 0;
  g.add(hinge);
  return g;
}

/** The sink: a steel basin set into the bench, with a gooseneck tap and a COLD lever. */
function sink() {
  const g = new THREE.Group();
  const steel = new THREE.MeshPhysicalMaterial({ color: "#c9cfd2", metalness: 1, roughness: 0.28, envMapIntensity: 1.4 });
  const basinW = 0.3,
    basinD = 0.22;
  // rim
  const rimShape = new THREE.Shape();
  rimShape.moveTo(-basinW / 2 - 0.02, -basinD / 2 - 0.02);
  rimShape.lineTo(basinW / 2 + 0.02, -basinD / 2 - 0.02);
  rimShape.lineTo(basinW / 2 + 0.02, basinD / 2 + 0.02);
  rimShape.lineTo(-basinW / 2 - 0.02, basinD / 2 + 0.02);
  const hole = new THREE.Path();
  hole.moveTo(-basinW / 2, -basinD / 2);
  hole.lineTo(-basinW / 2, basinD / 2);
  hole.lineTo(basinW / 2, basinD / 2);
  hole.lineTo(basinW / 2, -basinD / 2);
  rimShape.holes.push(hole);
  const rim = mesh(new THREE.ShapeGeometry(rimShape), steel, false);
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.0015;
  g.add(rim);
  const basin = mesh(new THREE.BoxGeometry(basinW, 0.14, basinD), new THREE.MeshPhysicalMaterial({ color: "#aeb6ba", metalness: 1, roughness: 0.35, side: THREE.BackSide }), false);
  basin.position.y = -0.07;
  g.add(basin);
  const drain = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.002, 32), new THREE.MeshStandardMaterial({ color: "#3b4144", metalness: 1, roughness: 0.4 }), false);
  drain.position.y = -0.139;
  g.add(drain);
  // gooseneck tap
  const neck = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, -0.13), new THREE.Vector3(0, 0.2, -0.13), new THREE.Vector3(0, 0.27, -0.08), new THREE.Vector3(0, 0.25, -0.03), new THREE.Vector3(0, 0.21, -0.02)]);
  g.add(mesh(new THREE.TubeGeometry(neck, 64, 0.009, 24, false), steel));
  const base = mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.02, 32), steel);
  base.position.set(0, 0.01, -0.13);
  g.add(base);
  const lever = mesh(new THREE.BoxGeometry(0.06, 0.008, 0.012), steel);
  lever.position.set(0.04, 0.035, -0.13);
  g.add(lever);
  const tagTex = label(400, 140, "#1d6fae", [{ text: "COLD", size: 96, weight: 900, color: "#ffffff", font: "mono", align: "center" }], { pad: 10 });
  const tag = mesh(new THREE.PlaneGeometry(0.03, 0.011), new THREE.MeshStandardMaterial({ map: tagTex }), false);
  tag.position.set(0.065, 0.035, -0.123);
  g.add(tag);
  g.userData.spout = new THREE.Vector3(0, 0.205, -0.02);
  return g;
}

function lightSwitch() {
  const g = new THREE.Group();
  const plate = mesh(new RoundedBoxGeometry(0.075, 0.12, 0.01, 3, 0.004), plastic("#e7e9e4", 0.35));
  g.add(plate);
  const rocker = mesh(new RoundedBoxGeometry(0.026, 0.05, 0.014, 3, 0.004), plastic("#ffffff", 0.3));
  rocker.position.z = 0.008;
  rocker.rotation.x = -0.25;
  g.add(rocker);
  const tagTex = label(600, 160, "#0f4c52", [{ text: "ROOM LIGHTS", size: 92, weight: 800, color: "#f2f6f1", font: "mono", align: "center" }], { pad: 10 });
  const tag = mesh(new THREE.PlaneGeometry(0.09, 0.024), new THREE.MeshStandardMaterial({ map: tagTex }), false);
  tag.position.y = -0.085;
  g.add(tag);
  return g;
}

/** The Field Manual itself, lying open-ish on the bench. */
function manual() {
  const g = new THREE.Group();
  const pages = mesh(new RoundedBoxGeometry(0.15, 0.012, 0.21, 2, 0.002), new THREE.MeshStandardMaterial({ color: "#f3f1ea", roughness: 0.9 }));
  pages.position.y = 0.006;
  g.add(pages);
  const cover = canvas(1050, 1470, (c) => {
    c.fillStyle = "#f7f6f1";
    c.fillRect(0, 0, 1050, 1470);
    text(c, [{ text: "CURIOCRATE C-CRATE STEM KIT", size: 34, weight: 700, color: "#2f7f86", font: "mono" }, { text: "CASE FILE LMN-2026", size: 40, weight: 700, font: "mono" }], 70, 70, 900);
    const gr = c.createRadialGradient(525, 560, 20, 525, 560, 360);
    gr.addColorStop(0, "#5fe3e0");
    gr.addColorStop(0.35, "#13575c");
    gr.addColorStop(1, "#08262a");
    c.fillStyle = gr;
    c.fillRect(70, 250, 910, 560);
    text(c, [{ text: "LUMINOL", size: 130, weight: 900, gap: 0 }, { text: "FIELD MANUAL", size: 130, weight: 900 }], 70, 880, 910);
    c.fillStyle = "#2f7f86";
    c.fillRect(70, 1210, 300, 12);
  });
  const top = mesh(new THREE.PlaneGeometry(0.15, 0.21), new THREE.MeshStandardMaterial({ map: cover, roughness: 0.6 }), false);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.0122;
  g.add(top);
  return g;
}

function pencil() {
  const g = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.15, 6), plastic("#2f7f86", 0.5));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const tip = mesh(new THREE.ConeGeometry(0.0038, 0.018, 6), new THREE.MeshStandardMaterial({ color: "#e6c9a0", roughness: 0.8 }));
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 0.084;
  g.add(tip);
  g.position.y = 0.0038;
  return g;
}

/** An articulated desk lamp: the warm key light in the scene comes from its head. */
function lamp() {
  const g = new THREE.Group();
  const metal = new THREE.MeshPhysicalMaterial({ color: "#1f2a2c", metalness: 0.6, roughness: 0.35 });
  const base = mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.015, 48), metal);
  base.position.y = 0.0075;
  g.add(base);
  const arm1 = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.36, 16), metal);
  arm1.position.set(0.05, 0.17, 0);
  arm1.rotation.z = -0.3;
  g.add(arm1);
  const arm2 = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.32, 16), metal);
  arm2.position.set(0.2, 0.36, 0);
  arm2.rotation.z = -1.25;
  g.add(arm2);
  const head = mesh(new THREE.ConeGeometry(0.06, 0.09, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: "#2f7f86", metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide }));
  head.position.set(0.35, 0.38, 0);
  head.rotation.z = 0.6;
  g.add(head);
  const bulb = mesh(new THREE.SphereGeometry(0.022, 24, 16), new THREE.MeshBasicMaterial({ color: "#fff3d6" }), false);
  bulb.position.set(0.37, 0.355, 0);
  g.add(bulb);
  return g;
}

// ---------- The scene ----------

export type SpriteId =
  | "kitClosed"
  | "kitOpen"
  | "beakerC"
  | "beakerT"
  | "liquidC"
  | "liquidT"
  | "glowC"
  | "glowT"
  | "sleeveRest"
  | "sleeveC"
  | "sleeveT"
  | "pipA"
  | "pipB"
  | "copper"
  | "copperCapped"
  | "goggles"
  | "gloves"
  | "coat";

/** Named points the stage needs (projected to pixels after rendering). */
export const ANCHORS: Record<string, [number, number, number]> = {};

export type Bench = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Everything static: room + bench + static objects. */
  plate: THREE.Object3D[];
  /** The back wall group, rendered as its own far layer for parallax. */
  wall: THREE.Object3D[];
  sprites: Record<SpriteId, { obj: THREE.Object3D; catcher?: number }>;
  catcher: THREE.Mesh;
  liquidMat: THREE.MeshPhysicalMaterial;
  glowMat: THREE.MeshBasicMaterial;
  lights: { key: THREE.SpotLight; fill: THREE.DirectionalLight; rim: THREE.DirectionalLight; amb: THREE.HemisphereLight };
  anchors: Record<string, THREE.Vector3>;
  studio: (obj: THREE.Object3D) => { obj: THREE.Object3D; cam: THREE.PerspectiveCamera };
  items: Record<string, () => THREE.Object3D>;
  makeKit: (open: boolean) => THREE.Object3D;
};

// Where everything sits (x across the bench, z towards the viewer). Fig. 3 order: beakers, reagents, copper, plate, pipettes, gloves.
const POS = {
  kit: [-0.53, -0.27],
  beakerC: [-0.26, 0.06],
  beakerT: [-0.08, 0.06],
  lum: [0.04, -0.08],
  carb: [0.1, -0.08],
  h2o2: [0.16, -0.08],
  copper: [0.22, -0.07],
  plate: [0.07, 0.15],
  pipA: [0.25, 0.15],
  pipB: [0.25, 0.2],
  gloves: [-0.44, 0.19],
  goggles: [-0.65, 0.14],
  coat: [-0.72, -0.07],
  sleeveRest: [-0.38, -0.12],
  sink: [0.47, -0.15],
  manual: [0.5, 0.2],
  pencil: [0.36, 0.07],
  lamp: [-0.98, -0.3],
} as const;

export function buildBench(canvasEl: HTMLCanvasElement): Bench {
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(39, W / H, 0.05, 20);
  camera.position.set(-0.07, 0.8, 1.05);
  camera.lookAt(-0.07, 0.0, -0.03);

  // Lights: a warm desk lamp as the key (top left), a cool fill, a teal rim from behind.
  const key = new THREE.SpotLight("#ffe3b8", 26, 3.2, 0.95, 0.75, 1.6);
  key.position.set(-0.63, 0.7, -0.15);
  key.target.position.set(-0.1, 0, 0.05);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.radius = 14;
  key.shadow.blurSamples = 24;
  key.shadow.bias = -0.0002;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight("#bcd8e6", 0.55);
  fill.position.set(1.2, 1.4, 1.6);
  fill.castShadow = true;
  fill.shadow.mapSize.set(2048, 2048);
  fill.shadow.radius = 22;
  fill.shadow.blurSamples = 24;
  Object.assign(fill.shadow.camera, { left: -1.4, right: 1.4, top: 1, bottom: -1, near: 0.1, far: 5 });
  scene.add(fill);
  const rim = new THREE.DirectionalLight("#5fd0c8", 0.8);
  rim.position.set(0.3, 0.8, -1.6);
  scene.add(rim);
  const amb = new THREE.HemisphereLight("#a8c7d0", "#0b0d0e", 0.35);
  scene.add(amb);

  const plate: THREE.Object3D[] = [];
  const wall: THREE.Object3D[] = [];
  const add = (o: THREE.Object3D, list = plate) => {
    scene.add(o);
    list.push(o);
    return o;
  };

  // Bench: black epoxy top with a cut-out for the sink, and a cabinet below.
  const top = new THREE.Shape();
  top.moveTo(-1.3, -0.45);
  top.lineTo(1.3, -0.45);
  top.lineTo(1.3, 0.45);
  top.lineTo(-1.3, 0.45);
  const cut = new THREE.Path();
  const [sx, sz] = POS.sink;
  cut.moveTo(sx - 0.15, -sz - 0.11);
  cut.lineTo(sx - 0.15, -sz + 0.11);
  cut.lineTo(sx + 0.15, -sz + 0.11);
  cut.lineTo(sx + 0.15, -sz - 0.11);
  top.holes.push(cut);
  const benchMap = benchTexture();
  benchMap.wrapS = benchMap.wrapT = THREE.RepeatWrapping;
  benchMap.repeat.set(0.4, 0.8);
  const benchGeo = new THREE.ExtrudeGeometry(top, { depth: 0.04, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 4, curveSegments: 4 });
  const benchTop = mesh(benchGeo, new THREE.MeshPhysicalMaterial({ map: benchMap, roughness: 0.32, roughnessMap: roughnessNoise(), clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.8 }), false);
  benchTop.rotation.x = -Math.PI / 2;
  benchTop.position.y = -0.046;
  add(benchTop);
  const cabinet = mesh(new THREE.BoxGeometry(2.6, 0.8, 0.86), new THREE.MeshStandardMaterial({ color: "#20383b", roughness: 0.6 }), false);
  cabinet.position.set(0, -0.46, 0.0);
  add(cabinet);
  add(at(sink(), POS.sink[0], 0, POS.sink[1]));

  // Back wall + things on it (its own layer).
  const wallMesh = mesh(new THREE.PlaneGeometry(4.2, 1.6), new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 }), false);
  wallMesh.position.set(0, 0.6, -0.47);
  add(wallMesh, wall);
  const splash = mesh(new THREE.PlaneGeometry(2.6, 0.18), new THREE.MeshStandardMaterial({ color: "#d9dfdb", roughness: 0.4 }), false);
  splash.position.set(0, 0.09, -0.465);
  add(splash, wall);
  const sign = mesh(new THREE.PlaneGeometry(0.9, 0.146), new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.6 }), false);
  sign.position.set(-0.55, 0.47, -0.462);
  add(sign, wall);
  const board = mesh(new THREE.BoxGeometry(0.75, 0.45, 0.02), new THREE.MeshStandardMaterial({ map: boardTexture(), roughness: 0.95 }), false);
  board.position.set(0.12, 0.43, -0.455);
  add(board, wall);
  const clock = mesh(new THREE.CircleGeometry(0.09, 64), new THREE.MeshStandardMaterial({ map: clockTexture(), roughness: 0.5 }), false);
  clock.position.set(0.66, 0.56, -0.462);
  add(clock, wall);
  const sw = at(lightSwitch(), 0.64, 0.27, -0.458);
  add(sw, wall);
  // shelf with bottles
  const shelf = mesh(new THREE.BoxGeometry(0.7, 0.018, 0.12), new THREE.MeshStandardMaterial({ color: "#2a3436", roughness: 0.6 }), false);
  shelf.position.set(-0.55, 0.45, -0.41);
  add(shelf, wall);
  for (let i = 0; i < 6; i++) {
    const b = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.1 + (i % 3) * 0.03, 24), new THREE.MeshPhysicalMaterial({ color: ["#6e4a1f", "#e8eae6", "#2b5a7a", "#e8eae6", "#6e4a1f", "#3a6b5e"][i], roughness: 0.2, transparent: true, opacity: 0.85 }), false);
    b.position.set(-0.82 + i * 0.1, 0.51 + (i % 3) * 0.015, -0.41);
    add(b, wall);
  }
  // blinds on the far left (shut)
  const blinds = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const slat = mesh(new THREE.BoxGeometry(0.42, 0.003, 0.03), new THREE.MeshStandardMaterial({ color: "#c8cdc9", roughness: 0.5 }), false);
    slat.position.set(0, i * 0.035, 0);
    slat.rotation.x = 0.9;
    blinds.add(slat);
  }
  blinds.position.set(-1.25, 0.25, -0.44);
  add(blinds, wall);

  // Static objects on the bench.
  add(at(bottle("LUMINOL", "Luminol solution", "25 mL", "#2f7f86", "#2f7f86"), POS.lum[0], 0, POS.lum[1], -0.05));
  add(at(bottle("CARB", "Sodium carbonate", "25 mL", "#6b5bd6", "#6b5bd6"), POS.carb[0], 0, POS.carb[1], 0.04));
  add(at(bottle("H2O2 3%", "Hydrogen peroxide", "10 mL", "#c2410c", "#c2410c"), POS.h2o2[0], 0, POS.h2o2[1], -0.02));
  add(at(wellPlate(), POS.plate[0], 0, POS.plate[1], 0.04));
  add(at(manual(), POS.manual[0], 0, POS.manual[1], -0.25));
  add(at(pencil(), POS.pencil[0], 0, POS.pencil[1], 0.5));
  add(at(lamp(), POS.lamp[0], 0, POS.lamp[1], 0.25));

  // Sprites.
  const liquidMat = new THREE.MeshPhysicalMaterial({ color: "#dff1f6", transparent: true, opacity: 0.5, roughness: 0.02, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false });
  const glowMat = new THREE.MeshBasicMaterial({ color: "#7af3ff", toneMapped: false });
  const bC = at(beaker("C"), POS.beakerC[0], 0, POS.beakerC[1]);
  const bT = at(beaker("T"), POS.beakerT[0], 0, POS.beakerT[1]);
  const lq = bC.userData.liquid as { r: number; maxH: number };
  const liquidC = at(liquid(lq.r, lq.maxH, liquidMat), POS.beakerC[0], 0, POS.beakerC[1]);
  const liquidT = at(liquid(lq.r, lq.maxH, liquidMat), POS.beakerT[0], 0, POS.beakerT[1]);
  const glowC = at(liquid(lq.r, lq.maxH, glowMat), POS.beakerC[0], 0, POS.beakerC[1]);
  const glowT = at(liquid(lq.r, lq.maxH, glowMat), POS.beakerT[0], 0, POS.beakerT[1]);
  const sprites: Bench["sprites"] = {
    kitClosed: { obj: at(kitBox(false), POS.kit[0], 0, POS.kit[1], 0.12), catcher: 0.55 },
    kitOpen: { obj: at(kitBox(true), POS.kit[0], 0, POS.kit[1], 0.12), catcher: 0.55 },
    beakerC: { obj: bC, catcher: 0.22 },
    beakerT: { obj: bT, catcher: 0.22 },
    liquidC: { obj: liquidC },
    liquidT: { obj: liquidT },
    glowC: { obj: glowC },
    glowT: { obj: glowT },
    sleeveRest: { obj: at(darkBox(false), POS.sleeveRest[0], 0, POS.sleeveRest[1]), catcher: 0.5 },
    sleeveC: { obj: at(darkBox(true), POS.beakerC[0], 0, POS.beakerC[1] - 0.03), catcher: 0.6 },
    sleeveT: { obj: at(darkBox(true), POS.beakerT[0], 0, POS.beakerT[1] - 0.03), catcher: 0.6 },
    pipA: { obj: at(pipette("A"), POS.pipA[0], 0, POS.pipA[1], 0.15), catcher: 0.4 },
    pipB: { obj: at(pipette("B"), POS.pipB[0], 0, POS.pipB[1], 0.15), catcher: 0.4 },
    copper: { obj: at(copperBottle(true), POS.copper[0], 0, POS.copper[1]), catcher: 0.4 },
    copperCapped: { obj: at(copperBottle(true), POS.copper[0], 0, POS.copper[1]), catcher: 0.4 },
    goggles: { obj: at(goggles(), POS.goggles[0], 0, POS.goggles[1], 0.35), catcher: 0.45 },
    gloves: { obj: at(gloves(), POS.gloves[0], 0, POS.gloves[1], 0.2), catcher: 0.45 },
    coat: { obj: at(coat(), POS.coat[0], 0, POS.coat[1], 0.3), catcher: 0.5 },
  };
  for (const sp of Object.values(sprites)) scene.add(sp.obj);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.ShadowMaterial({ opacity: 0.5 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.0002;
  catcher.receiveShadow = true;
  scene.add(catcher);

  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o !== catcher) (o as THREE.Mesh).receiveShadow = true;
  });

  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const anchors: Record<string, THREE.Vector3> = {
    lid: P(POS.kit[0], 0.11, POS.kit[1]),
    kit: P(POS.kit[0], 0.05, POS.kit[1]),
    beakerC: P(POS.beakerC[0], 0.04, POS.beakerC[1]),
    beakerT: P(POS.beakerT[0], 0.04, POS.beakerT[1]),
    beakerC_top: P(POS.beakerC[0], 0.075, POS.beakerC[1]),
    beakerT_top: P(POS.beakerT[0], 0.075, POS.beakerT[1]),
    liqC_bottom: P(POS.beakerC[0], 0.0012, POS.beakerC[1] + lq.r),
    liqC_top: P(POS.beakerC[0], lq.maxH + 0.0012, POS.beakerC[1] + lq.r),
    liqT_bottom: P(POS.beakerT[0], 0.0012, POS.beakerT[1] + lq.r),
    liqT_top: P(POS.beakerT[0], lq.maxH + 0.0012, POS.beakerT[1] + lq.r),
    lum: P(POS.lum[0], 0.05, POS.lum[1]),
    carb: P(POS.carb[0], 0.05, POS.carb[1]),
    h2o2: P(POS.h2o2[0], 0.05, POS.h2o2[1]),
    copper: P(POS.copper[0], 0.045, POS.copper[1]),
    plate: P(POS.plate[0], 0.012, POS.plate[1]),
    pipA: P(POS.pipA[0] + 0.01, 0.008, POS.pipA[1]),
    pipB: P(POS.pipB[0] + 0.01, 0.008, POS.pipB[1]),
    gloves: P(POS.gloves[0], 0.01, POS.gloves[1]),
    goggles: P(POS.goggles[0], 0.03, POS.goggles[1]),
    coat: P(POS.coat[0], 0.03, POS.coat[1]),
    sleeve: P(POS.sleeveRest[0], 0.01, POS.sleeveRest[1]),
    sleeveC: P(POS.beakerC[0], 0.07, POS.beakerC[1]),
    sleeveT: P(POS.beakerT[0], 0.07, POS.beakerT[1]),
    glowC: P(POS.beakerC[0], 0.035, POS.beakerC[1]),
    glowT: P(POS.beakerT[0], 0.035, POS.beakerT[1]),
    sink: P(POS.sink[0], 0.02, POS.sink[1]),
    spout: P(POS.sink[0], 0.2, POS.sink[1] - 0.02),
    switch: P(0.64, 0.27, -0.458),
    pencil: P(POS.pencil[0], 0.005, POS.pencil[1]),
    manual: P(POS.manual[0], 0.012, POS.manual[1]),
    board: P(0.12, 0.43, -0.455),
  };
  // wells, in world space (the plate is rotated slightly)
  const plateRot = new THREE.Matrix4().makeRotationY(0.04);
  WELL_XZ.forEach(([x, z], i) => {
    anchors[`well${i + 1}`] = new THREE.Vector3(x, 0.012, z).applyMatrix4(plateRot).add(P(POS.plate[0], 0, POS.plate[1]));
  });

  const studio = (obj: THREE.Object3D) => {
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const cam = new THREE.PerspectiveCamera(26, 1, 0.01, 10);
    cam.position.copy(c).add(new THREE.Vector3(0.0, size * 0.95, size * 1.9));
    cam.lookAt(c);
    return { obj, cam };
  };

  const items: Bench["items"] = {
    beakerC: () => beaker("C"),
    beakerT: () => beaker("T"),
    lum: () => bottle("LUMINOL", "Luminol solution", "25 mL", "#2f7f86", "#2f7f86"),
    carb: () => bottle("CARB", "Sodium carbonate", "25 mL", "#6b5bd6", "#6b5bd6"),
    h2o2: () => bottle("H2O2 3%", "Hydrogen peroxide", "10 mL", "#c2410c", "#c2410c"),
    copper: () => copperBottle(true),
    plate: () => wellPlate(),
    pipA: () => pipette("A"),
    pipB: () => pipette("B"),
    gloves: () => gloves(),
    sleeve: () => darkBox(true),
    sleeveFlat: () => darkBox(false),
    pencil: () => pencil(),
    goggles: () => goggles(),
    coat: () => coat(),
  };

  return { renderer, scene, camera, plate, wall, sprites, catcher, liquidMat, glowMat, lights: { key, fill, rim, amb }, anchors, studio, items, makeKit: kitBox };
}
