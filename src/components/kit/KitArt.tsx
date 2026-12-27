import styles from "./KitArt.module.css";

// Decorative kit illustrations (pure SVG, colors from theme tokens via CSS module).
export function KitArt({ kit, className = "" }: { kit: string; className?: string }) {
  if (kit === "circuits") return <CircuitArt className={className} />;
  if (kit === "clean-water") return <WaterArt className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- a small picture of the first chemistry lab
  if (kit === "chemistry-labs") return <img src="/kits/chemistry-labs.webp" alt="" width={720} height={450} loading="lazy" className={`${styles.art} ${styles.photo} ${className}`} />;
  return <TubesArt className={className} />;
}

function TubesArt({ className }: { className: string }) {
  // The Luminol kit as in the Field Manual: Beaker C, Beaker T glowing inside the open dark box, and the
  // sealed 6-well swab plate (wells 1-3 glow, 4-6 stay dark).
  const wells = [1, 0.75, 0.45, 0, 0, 0];
  return (
    <svg viewBox="0 0 360 220" className={`${styles.art} ${className}`} aria-hidden="true" focusable="false">
      <ellipse cx="180" cy="196" rx="170" ry="18" className={styles.lumHalo} />
      {/* Beaker C */}
      <g transform="translate(28 92)">
        <path d="M0 0 h50 v78 a8 8 0 0 1 -8 8 h-34 a8 8 0 0 1 -8 -8 z" className={styles.tube} />
        <path d="M3 34 h44 v44 a6 6 0 0 1 -6 6 h-32 a6 6 0 0 1 -6 -6 z" className={styles.liquid} opacity={0.25} />
        <rect x="17" y="12" width="16" height="16" rx="2" className={styles.cap} />
      </g>
      {/* The dark box, open at the front, with Beaker T glowing inside */}
      <g transform="translate(96 52)">
        <path d="M0 18 L18 0 H142 V122 L124 140 H0 Z" fill="#0b0d0e" />
        <path d="M18 0 V18 H142" fill="none" stroke="#2a3133" strokeWidth="2" />
        <rect x="10" y="26" width="104" height="108" fill="#030405" />
        <circle cx="62" cy="96" r="44" className={styles.tubeGlow} opacity={0.9} />
        <path d="M37 52 h50 v70 a8 8 0 0 1 -8 8 h-34 a8 8 0 0 1 -8 -8 z" className={styles.tube} />
        <path d="M40 78 h44 v44 a6 6 0 0 1 -6 6 h-32 a6 6 0 0 1 -6 -6 z" className={styles.liquid} />
      </g>
      {/* 6-well plate */}
      <g transform="translate(254 128)">
        <rect x="0" y="0" width="92" height="60" rx="8" className={styles.cap} />
        {wells.map((g, i) => (
          <g key={i} transform={`translate(${16 + (i % 3) * 30} ${17 + Math.floor(i / 3) * 27})`}>
            {g > 0 && <circle r="13" className={styles.tubeGlow} opacity={g * 0.7} />}
            <circle r="10" className={styles.tube} />
            {g > 0 && <circle r="8" className={styles.liquid} opacity={0.3 + g * 0.7} />}
          </g>
        ))}
      </g>
    </svg>
  );
}

function CircuitArt({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 360 220" className={`${styles.art} ${className}`} aria-hidden="true" focusable="false">
      <circle cx="250" cy="70" r="58" className={styles.bulbHalo} />
      <path d="M60 150 H130 M190 150 H250 V108" className={styles.wire} />
      <path d="M60 150 V70 H218" className={styles.wire} />
      <rect x="128" y="132" width="64" height="36" rx="6" className={styles.battery} />
      <rect x="192" y="143" width="6" height="14" rx="1" className={styles.batteryTip} />
      <text x="160" y="155" textAnchor="middle" className={styles.batteryText}>
        +  1.5V  −
      </text>
      <circle cx="250" cy="70" r="30" className={styles.bulb} />
      <path d="M238 76 q12 -22 24 0" className={styles.filament} />
      <rect x="238" y="98" width="24" height="12" rx="2" className={styles.base} />
      <circle cx="60" cy="150" r="5" className={styles.node} />
      <circle cx="60" cy="70" r="5" className={styles.node} />
      <path d="M86 70 l18 -12" className={styles.switch} />
      <circle cx="86" cy="70" r="4" className={styles.node} />
      <circle cx="108" cy="70" r="4" className={styles.node} />
    </svg>
  );
}

function WaterArt({ className }: { className: string }) {
  const layers = [
    { y: 64, h: 22, cls: styles.cotton },
    { y: 86, h: 30, cls: styles.charcoal },
    { y: 116, h: 30, cls: styles.sand },
    { y: 146, h: 26, cls: styles.gravel },
  ];
  return (
    <svg viewBox="0 0 360 220" className={`${styles.art} ${className}`} aria-hidden="true" focusable="false">
      <ellipse cx="180" cy="196" rx="150" ry="18" className={styles.waterHalo} />
      <path d="M120 20 h60 l-8 30 h-44 z" className={styles.dirty} />
      <rect x="130" y="56" width="100" height="122" rx="8" className={styles.column} />
      {layers.map((l, i) => (
        <rect key={i} x="134" y={l.y} width="92" height={l.h} className={l.cls} />
      ))}
      <path d="M170 178 v10 M180 178 v16 M190 178 v10" className={styles.drip} />
      <rect x="250" y="120" width="60" height="70" rx="6" className={styles.glass} />
      <rect x="254" y="148" width="52" height="38" rx="3" className={styles.clean} />
      <text x="280" y="210" textAnchor="middle" className={styles.num}>
        NTU 4
      </text>
    </svg>
  );
}
