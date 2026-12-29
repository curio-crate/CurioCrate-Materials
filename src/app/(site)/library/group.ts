import type { Supplies } from "./lab-supplies";

export type LibraryItem = {
  id: string;
  /** The lesson or lab this belongs to: its worksheet, video or prep lesson. */
  parentId: string | null;
  title: string;
  summary: string;
  type: string;
  typeLabel: string;
  minutes: number | null;
  kitSlug: string;
  kitName: string;
  cap: string;
  ngss: string[];
  href: string;
  locked: boolean;
  order: number;
  /** Chemistry labs: their number in the series and what they need on the bench. */
  number?: number;
  supplies?: Supplies;
};

/** One card: a lesson or lab, with everything that goes with it. */
export type Unit = { main: LibraryItem; parts: LibraryItem[] };

const KIT_WIDE = new Set(["pdf", "manual", "training", "video"]);

/**
 * Sorts a flat list into cards. Lessons and labs each get one, holding their own materials. What belongs to no single
 * lesson (teacher guide, training) is `wide`, shown once for the whole kit. Nothing is ever dropped.
 */
export function groupItems(items: LibraryItem[]): { units: Unit[]; wide: LibraryItem[] } {
  const byId = new Map(items.map((i) => [i.id, i]));
  // An item's card is its topmost ancestor in the list (a worksheet of a prep lesson belongs to that lesson's lab).
  const top = (i: LibraryItem) => {
    let at = i;
    for (let hops = 0; hops < 5; hops++) {
      const up = at.parentId ? byId.get(at.parentId) : undefined;
      if (!up) break;
      at = up;
    }
    return at;
  };
  const units = new Map<string, Unit>();
  const wide: LibraryItem[] = [];
  const sorted = [...items].sort((a, b) => a.order - b.order);
  for (const i of sorted) if (top(i) === i && !KIT_WIDE.has(i.type)) units.set(i.id, { main: i, parts: [] });
  for (const i of sorted) {
    if (units.has(i.id)) continue;
    const unit = units.get(top(i).id);
    if (unit) unit.parts.push(i);
    else wide.push(i);
  }
  return { units: [...units.values()], wide };
}

export type LibraryFilter = { words: string[]; type: string; standard: string; time: string };

export function matches(i: LibraryItem, f: LibraryFilter, context = "") {
  if (f.type && i.type !== f.type) return false;
  if (f.standard && !i.ngss.includes(f.standard)) return false;
  if (f.time && (i.minutes === null || i.minutes > Number(f.time))) return false;
  if (!f.words.length) return true;
  const hay = `${i.title} ${i.summary} ${i.kitName} ${i.typeLabel} ${i.ngss.join(" ")} ${[...(i.supplies?.kit ?? []), ...(i.supplies?.school ?? [])].join(" ")} ${context}`.toLowerCase();
  return f.words.every((w) => hay.includes(w));
}

/** A card stays when the lesson or lab matches, or when something on it does. */
export const unitMatches = (u: Unit, f: LibraryFilter) => matches(u.main, f) || u.parts.some((p) => matches(p, f, u.main.title));
