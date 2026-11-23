import type { Speaker } from "./procedure";

/** The two people who run the lab with you. Names, roles, badges and bios as written for the Luminol case. */
export const CAST: Record<Speaker, { name: string; role: string; badge: string; bio: string; tint: string }> = {
  mara: {
    name: "Dr. Mara Okonkwo",
    role: "Unit Director",
    badge: "4471",
    bio: "Runs the lab. Teaches the chemistry. Has given evidence in court 61 times and twice told a prosecutor their case was not strong enough to bring.",
    tint: "#e3f0f4",
  },
  ray: {
    name: "Ray Delgado",
    role: "Evidence Technician",
    badge: "2208",
    bio: "Nineteen years at the bench. He handles the hands on part. Every warning he gives you is something he has watched somebody do, usually on a case that mattered.",
    tint: "#f5efe3",
  },
};

const INK = "#0b0b0b";
const TEAL = "#2f7f86";

/** Line-art portrait (decorative: the name is always written beside it). */
export function Portrait({ who, size = 72 }: { who: Speaker; size?: number }) {
  const c = CAST[who];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" style={{ display: "block", borderRadius: 6 }}>
      <rect width="100" height="100" fill={c.tint} />
      {who === "mara" ? (
        <g stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          {/* long straight hair behind the shoulders */}
          <path d="M27 76 V40 C27 20 38 12 50 12 C62 12 73 20 73 40 V76 Z" fill={INK} />
          {/* shoulders, coat */}
          <path d="M12 100 C14 82 28 74 50 74 C72 74 86 82 88 100" fill="#fff" />
          <path d="M42 74 L50 84 L58 74" fill="#fff" />
          <path d="M40 75 L45 96 M60 75 L55 96" stroke={TEAL} strokeWidth="3.4" />
          {/* neck and face */}
          <path d="M44 62 V74 H56 V62" fill="#fff" />
          <ellipse cx="50" cy="45" rx="17" ry="20" fill="#fff" />
          {/* fringe */}
          <path d="M33 42 C34 28 42 24 50 24 C58 24 66 28 67 42 C60 34 44 33 33 42 Z" fill={INK} />
          {/* brows, eyes, nose, mouth */}
          <path d="M39 43 H46 M54 43 H61" />
          <path d="M41 48 H45 M55 48 H59" strokeWidth="3" />
          <path d="M50 50 V56 H52" strokeWidth="2.2" />
          <path d="M45 61 H55" strokeWidth="2.4" />
          {/* earrings */}
          <circle cx="32" cy="54" r="2.3" fill={TEAL} stroke="none" />
          <circle cx="68" cy="54" r="2.3" fill={TEAL} stroke="none" />
        </g>
      ) : (
        <g stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          {/* shoulders, coat */}
          <path d="M10 100 C12 80 28 72 50 72 C72 72 88 80 90 100" fill="#fff" />
          <path d="M42 72 L50 82 L58 72" fill="#fff" />
          <path d="M40 73 L45 96 M60 73 L55 96" stroke={TEAL} strokeWidth="3.4" />
          {/* neck, ears, face */}
          <path d="M43 62 V72 H57 V62" fill="#fff" />
          <ellipse cx="31" cy="48" rx="4" ry="6" fill="#fff" />
          <ellipse cx="69" cy="48" rx="4" ry="6" fill="#fff" />
          <ellipse cx="50" cy="46" rx="18" ry="20" fill="#fff" />
          {/* short hair, grey at the temples */}
          <path d="M32 42 C31 26 40 20 50 20 C60 20 69 26 68 42 C64 34 58 31 50 31 C42 31 36 34 32 42 Z" fill={INK} />
          <path d="M32.5 40 C32 36 33 33 35 31" stroke="#9a9a9a" strokeWidth="4" />
          <path d="M67.5 40 C68 36 67 33 65 31" stroke="#9a9a9a" strokeWidth="4" />
          {/* brows, eyes, nose, moustache, mouth */}
          <path d="M39 41 L46 40 M54 40 L61 41" strokeWidth="3" />
          <path d="M41 46 H45 M55 46 H59" strokeWidth="3" />
          <path d="M50 49 V55 H52" strokeWidth="2.2" />
          <path d="M43 59 C46 57 54 57 57 59 C54 61 46 61 43 59 Z" fill={INK} strokeWidth="1.6" />
          <path d="M46 64 H54" strokeWidth="2.2" />
        </g>
      )}
    </svg>
  );
}

/** Curie.AI's mark: a small spark, so it reads as a tool, not a person. */
export function CurieMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false" style={{ display: "block" }}>
      <rect width="40" height="40" rx="12" fill="#0b2a5c" />
      <path d="M20 8 L23 17 L32 20 L23 23 L20 32 L17 23 L8 20 L17 17 Z" fill="#7ee6ff" />
      <circle cx="29" cy="11" r="2" fill="#ffffff" />
    </svg>
  );
}
