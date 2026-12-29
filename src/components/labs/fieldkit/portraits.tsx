/*
 * Illustrated portraits for the people in CurioCrate's case labs: shaded, full-colour busts drawn in SVG (no image
 * files, so they stay sharp at any size and work behind any school filter). Decorative: a name is always written
 * next to every portrait, so each one is aria-hidden.
 *
 * One drawing system for every face (same proportions, light from the upper left, the same teal backdrop), so a new
 * character for a future lab only needs a new entry in PEOPLE.
 */
import { useId } from "react";

type Hair = "bun" | "short" | "pulled" | "curly" | "long" | "side";
type Person = {
  skin: string;
  skinShade: string;
  hair: Hair;
  hairColor: string;
  hairShine: string;
  /** clothing: base and shade colours, and what's drawn on top */
  top: string;
  topShade: string;
  outfit: "labcoat" | "polo" | "uniform" | "coverall" | "cardigan" | "suit";
  inner?: string;
  glasses?: boolean;
  mustache?: boolean;
  stubble?: boolean;
  grey?: boolean;
  badge?: string;
  brow?: string;
  bg: string;
};

export type PersonId = "mara" | "ray" | "dana" | "theo" | "priya" | "lawyer";

export const PEOPLE: Record<PersonId, Person> = {
  mara: { skin: "#7a4a2f", skinShade: "#5a3320", hair: "bun", hairColor: "#1b1411", hairShine: "#4a3a33", top: "#f6f6f2", topShade: "#cfd6d3", outfit: "labcoat", inner: "#1f6f75", glasses: true, badge: "4471", bg: "#d7ebe8" },
  ray: { skin: "#b97f55", skinShade: "#8f5c3a", hair: "short", hairColor: "#4b4642", hairShine: "#9b958f", grey: true, mustache: true, top: "#26404a", topShade: "#182c33", outfit: "polo", badge: "2208", bg: "#efe6d6" },
  dana: { skin: "#c48a5f", skinShade: "#9a6440", hair: "pulled", hairColor: "#2a1d16", hairShine: "#5d463a", top: "#1f2d4a", topShade: "#141e33", outfit: "uniform", bg: "#dfe4ee" },
  theo: { skin: "#dcae86", skinShade: "#b4835e", hair: "curly", hairColor: "#2b211b", hairShine: "#5b4a3f", stubble: true, top: "#6d7478", topShade: "#4c5256", outfit: "coverall", bg: "#e4e6e3" },
  priya: { skin: "#a8714c", skinShade: "#7f5133", hair: "long", hairColor: "#140f0d", hairShine: "#3e322c", top: "#8a4f6a", topShade: "#663a4f", outfit: "cardigan", inner: "#f1ece4", glasses: true, bg: "#f1e3e8" },
  lawyer: { skin: "#e2b896", skinShade: "#bd8e6c", hair: "side", hairColor: "#8d8782", hairShine: "#c9c4bf", grey: true, top: "#23272e", topShade: "#14171c", outfit: "suit", inner: "#7a1f2b", bg: "#e6e2dc" },
};

export function Portrait({ who, size = 96, framed = true }: { who: PersonId; size?: number; framed?: boolean }) {
  const p = PEOPLE[who];
  const id = useId().replace(/:/g, "");
  const g = (n: string) => `${id}-${n}`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false" style={{ display: "block", borderRadius: framed ? 10 : 0 }}>
      <defs>
        <radialGradient id={g("bg")} cx="35%" cy="30%" r="85%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="0.55" stopColor={p.bg} />
          <stop offset="1" stopColor={p.bg} stopOpacity="0.9" />
        </radialGradient>
        <radialGradient id={g("skin")} cx="38%" cy="34%" r="70%">
          <stop offset="0" stopColor={lighten(p.skin, 0.18)} />
          <stop offset="0.6" stopColor={p.skin} />
          <stop offset="1" stopColor={p.skinShade} />
        </radialGradient>
        <linearGradient id={g("top")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={lighten(p.top, 0.12)} />
          <stop offset="0.6" stopColor={p.top} />
          <stop offset="1" stopColor={p.topShade} />
        </linearGradient>
        <linearGradient id={g("hair")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p.hairShine} />
          <stop offset="0.45" stopColor={p.hairColor} />
          <stop offset="1" stopColor={p.hairColor} />
        </linearGradient>
        <clipPath id={g("clip")}>
          <rect width="120" height="120" rx={framed ? 10 : 0} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${g("clip")})`}>
        <rect width="120" height="120" fill={`url(#${g("bg")})`} />
        {/* hair behind the head */}
        {p.hair === "long" && <path d="M33 52 C30 30 44 18 60 18 C78 18 90 30 87 54 L92 104 L28 104 Z" fill={`url(#${g("hair")})`} />}
        {p.hair === "pulled" && <ellipse cx="60" cy="40" rx="27" ry="24" fill={`url(#${g("hair")})`} />}
        {p.hair === "bun" && <circle cx="60" cy="17" r="11" fill={`url(#${g("hair")})`} />}
        {/* body */}
        <Body p={p} g={g} />
        {/* neck */}
        <path d="M51 70 L51 84 C55 88 65 88 69 84 L69 70 Z" fill={p.skinShade} />
        <path d="M51 78 C56 82 64 82 69 78 L69 84 C65 88 55 88 51 84 Z" fill="#000" opacity="0.12" />
        {/* ears */}
        <ellipse cx="38.5" cy="52" rx="4.2" ry="6.5" fill={p.skinShade} />
        <ellipse cx="81.5" cy="52" rx="4.2" ry="6.5" fill={p.skin} />
        {/* head */}
        <path d="M39 46 C39 30 48 22 60 22 C72 22 81 30 81 46 L81 54 C81 68 71 77 60 77 C49 77 39 68 39 54 Z" fill={`url(#${g("skin")})`} />
        {/* jaw shadow and cheek warmth */}
        <path d="M43 60 C46 71 53 76 60 76 C67 76 74 71 77 60 C73 69 67 73 60 73 C53 73 47 69 43 60 Z" fill="#000" opacity="0.1" />
        <ellipse cx="47.5" cy="58" rx="5" ry="3" fill="#e0716a" opacity="0.18" />
        <ellipse cx="72.5" cy="58" rx="5" ry="3" fill="#e0716a" opacity="0.18" />
        {p.stubble && <path d="M44 60 C47 72 54 76 60 76 C66 76 73 72 76 60 C72 66 67 69 60 69 C53 69 48 66 44 60 Z" fill={p.hairColor} opacity="0.22" />}
        {/* brows */}
        <path d="M45.5 44.5 C48.5 42.5 52.5 42.3 55 43.6" stroke={p.grey ? "#6b6560" : p.hairColor} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <path d="M65 43.6 C67.5 42.3 71.5 42.5 74.5 44.5" stroke={p.grey ? "#6b6560" : p.hairColor} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        {/* eyes */}
        {[50.3, 69.7].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="50.5" rx="4.4" ry="2.9" fill="#fbfaf7" />
            <circle cx={x + 0.4} cy="50.6" r="2.25" fill="#3a2a22" />
            <circle cx={x + 0.4} cy="50.6" r="1.1" fill="#0d0a09" />
            <circle cx={x + 1.2} cy="49.7" r="0.7" fill="#fff" />
            <path d={`M${x - 4.6} 50 C${x - 2} 47.2 ${x + 2.2} 47.2 ${x + 4.6} 49.6`} stroke="#1c1512" strokeWidth="1.1" fill="none" strokeLinecap="round" />
          </g>
        ))}
        {/* nose */}
        <path d="M60 51 C59.2 56 57.4 59 57.6 60.6 C58.6 61.6 61.6 61.6 62.6 60.6" stroke={p.skinShade} strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <ellipse cx="61" cy="55" rx="1.2" ry="3.2" fill="#fff" opacity="0.18" />
        {/* mouth */}
        {p.mustache && <path d="M52.5 64.2 C55 61.6 58.5 62 60 63.2 C61.5 62 65 61.6 67.5 64.2 C64.5 65.2 62 64.6 60 64.4 C58 64.6 55.5 65.2 52.5 64.2 Z" fill={p.hairColor} />}
        <path d="M54.5 66 C57 67.8 63 67.8 65.5 66" stroke="#7a3b35" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M56.5 68.6 C58.6 69.4 61.4 69.4 63.5 68.6" stroke="#000" strokeOpacity="0.12" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        {/* hair in front */}
        <HairFront p={p} g={g} />
        {p.hair === "pulled" && <path d="M79 36 C92 40 96 58 90 78 C88 70 85 60 81 52 Z" fill={`url(#${g("hair")})`} />}
        {p.glasses && (
          <g fill="none" stroke="#1d2b2f" strokeWidth="1.5">
            <rect x="43.4" y="45.6" width="13.6" height="10" rx="3.6" fill="#ffffff" fillOpacity="0.12" />
            <rect x="63" y="45.6" width="13.6" height="10" rx="3.6" fill="#ffffff" fillOpacity="0.12" />
            <path d="M57 49.5 C58.6 48.4 61.4 48.4 63 49.5" />
            <path d="M43.4 49 L39.5 47.5 M76.6 49 L80.5 47.5" />
          </g>
        )}
      </g>
    </svg>
  );
}

function Body({ p, g }: { p: Person; g: (n: string) => string }) {
  const shoulders = "M14 120 C15 98 30 86 50 83 L70 83 C90 86 105 98 106 120 Z";
  return (
    <g>
      <path d={shoulders} fill={`url(#${g("top")})`} />
      {p.outfit === "labcoat" && (
        <>
          <path d="M50 83 L60 102 L70 83 C67 92 63 98 60 101 C57 98 53 92 50 83 Z" fill={p.inner} />
          <path d="M48 83 L58 120 L44 120 L36 92 Z M72 83 L62 120 L76 120 L84 92 Z" fill="#ffffff" opacity="0.65" />
          <path d="M48 83 L58 116 M72 83 L62 116" stroke={p.topShade} strokeWidth="1.4" />
        </>
      )}
      {p.outfit === "polo" && (
        <>
          <path d="M49 83 L60 95 L71 83 L74 87 L62 100 L58 100 L46 87 Z" fill={p.topShade} />
          <circle cx="60" cy="104" r="1.3" fill="#d9dfdc" />
          <rect x="74" y="98" width="16" height="8" rx="1.5" fill="#2f7f86" />
          <text x="82" y="104" textAnchor="middle" fontSize="4.6" fontWeight="700" fill="#fff" fontFamily="monospace">EVID</text>
        </>
      )}
      {p.outfit === "uniform" && (
        <>
          <path d="M49 83 L60 96 L71 83 L74 88 L60 104 L46 88 Z" fill="#e9edf3" />
          <path d="M56 96 L60 120 L64 96 Z" fill="#141e33" />
          <path d="M77 96 L86 94 L88 103 L80 106 Z" fill="#d9b44a" />
          <path d="M26 96 C30 92 36 90 40 92" stroke="#d9b44a" strokeWidth="2" fill="none" />
        </>
      )}
      {p.outfit === "coverall" && (
        <>
          <path d="M50 83 L60 92 L70 83 L72 86 L60 98 L48 86 Z" fill={p.topShade} />
          <path d="M60 98 L60 120" stroke="#2b2f31" strokeWidth="1.6" />
          <rect x="70" y="100" width="12" height="9" rx="1" fill="none" stroke={p.topShade} strokeWidth="1.4" />
        </>
      )}
      {p.outfit === "cardigan" && (
        <>
          <path d="M48 83 C52 92 56 96 60 97 C64 96 68 92 72 83 L66 120 L54 120 Z" fill={p.inner} />
          <path d="M48 83 L56 120 M72 83 L64 120" stroke={p.topShade} strokeWidth="1.6" />
          <path d="M58 97 L52 118 L57 118" stroke="#2f7f86" strokeWidth="1.4" fill="none" />
          <rect x="49" y="108" width="11" height="8" rx="1.2" fill="#fff" stroke="#2f7f86" strokeWidth="0.8" />
        </>
      )}
      {p.outfit === "suit" && (
        <>
          <path d="M50 83 L60 99 L70 83 Z" fill="#f2f0eb" />
          <path d="M58 88 L60 86 L62 88 L61.5 108 L60 111 L58.5 108 Z" fill={p.inner} />
          <path d="M48 83 L58 104 L52 120 L36 120 L34 94 Z M72 83 L62 104 L68 120 L84 120 L86 94 Z" fill={p.topShade} opacity="0.85" />
        </>
      )}
      {p.badge && (
        <g>
          <path d="M53 84 L57 98 M67 84 L63 98" stroke="#2f7f86" strokeWidth="1.4" />
          <rect x="54" y="98" width="12" height="15" rx="1.6" fill="#fff" stroke="#c9d2cf" strokeWidth="0.6" />
          <rect x="54" y="98" width="12" height="4" rx="1.2" fill="#0f4c52" />
          <text x="60" y="110" textAnchor="middle" fontSize="3.6" fontWeight="700" fill="#0f4c52" fontFamily="monospace">{p.badge}</text>
        </g>
      )}
    </g>
  );
}

function HairFront({ p, g }: { p: Person; g: (n: string) => string }) {
  const fill = `url(#${g("hair")})`;
  switch (p.hair) {
    case "bun":
      return <path d="M38 48 C36 28 47 20 60 20 C73 20 84 28 82 48 C80 38 76 33 70 31 C63 34 52 34 46 31 C42 35 39 40 38 48 Z" fill={fill} />;
    case "short":
      return <path d="M38.5 46 C37 28 48 19 61 20 C74 21 83 29 81.5 45 C80 37 77 33 72 31.5 C66 30 55 31 48 31 C43 33 40 38 38.5 46 Z" fill={fill} />;
    case "pulled":
      return <path d="M38.5 48 C37 29 48 20 60 20 C72 20 83 29 81.5 48 C79 37 73 31 64 30 C56 30 46 32 42 38 C40 41 39 44 38.5 48 Z" fill={fill} />;
    case "curly":
      return (
        <g fill={fill}>
          <path d="M38 47 C35 28 47 18 60 18 C74 18 85 28 82 47 C79 38 74 33 66 32 C58 31 47 33 43 38 Z" />
          {[42, 48, 54, 60, 66, 72, 78].map((x, i) => (
            <circle key={x} cx={x} cy={i % 2 ? 22 : 25} r="6" />
          ))}
        </g>
      );
    case "long":
      return <path d="M37 60 C33 32 46 19 60 19 C75 19 87 32 83 60 C81 44 76 36 66 32 C60 36 50 38 42 40 C39 46 38 52 37 60 Z" fill={fill} />;
    case "side":
      return <path d="M38.5 47 C37 30 47 21 60 21 C74 21 83 30 81.5 46 C79 37 74 32 66 31 L48 33 C43 36 40 41 38.5 47 Z M48 33 C55 30 63 29 70 31 C63 32 56 34 50 37 Z" fill={fill} />;
  }
}

function lighten(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.min(255, Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * amt));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}
