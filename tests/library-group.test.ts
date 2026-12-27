import { describe, expect, it } from "vitest";
import { groupItems, matches, unitMatches, type LibraryItem } from "@/app/(site)/library/group";
import { LAB_LESSON, LAB_SUPPLIES } from "@/app/(site)/library/lab-supplies";
import { CHEM_LABS } from "@/content/chem-labs";
import { CONTENT } from "@/content/lessons";

const item = (id: string, type: string, parentId: string | null = null, more: Partial<LibraryItem> = {}): LibraryItem => ({
  id, parentId, type, title: id, summary: "", typeLabel: type, minutes: null, kitSlug: "k", kitName: "Kit", cap: "blue", ngss: [], href: `/${id}`, locked: false, order: 0, ...more,
});
const none = { words: [], type: "", standard: "", time: "" };

describe("library cards", () => {
  it("puts every item on its own lesson or lab, and drops nothing", () => {
    const items = [item("lab", "lab"), item("prep", "instructions", "lab"), item("sheet", "pdf", "prep"), item("lesson", "instructions"), item("film", "video", "lesson"), item("guide", "pdf"), item("training", "training"), item("walkthrough", "video", "training"), item("orphan", "pdf", "gone")];
    const { units, wide } = groupItems(items);
    expect(units.map((u) => [u.main.id, u.parts.map((p) => p.id)])).toEqual([["lab", ["prep", "sheet"]], ["lesson", ["film"]]]);
    expect(wide.map((i) => i.id)).toEqual(["guide", "training", "walkthrough", "orphan"]);
  });

  it("finds a card by its materials", () => {
    const [u] = groupItems([item("lab", "lab", null, { supplies: { kit: ["Citric acid"], school: ["Ice"] } }), item("sheet", "pdf", "lab")]).units;
    expect(unitMatches(u, { ...none, words: ["citric"] })).toBe(true);
    expect(unitMatches(u, { ...none, words: ["ice"] })).toBe(true);
    expect(unitMatches(u, { ...none, type: "pdf" })).toBe(true);
    expect(unitMatches(u, { ...none, type: "video" })).toBe(false);
    expect(matches(item("x", "lab", null, { minutes: 30 }), { ...none, time: "20" })).toBe(false);
  });

  it("has supplies for every chemistry lab, and only real labs and lessons", () => {
    expect(Object.keys(LAB_SUPPLIES).sort()).toEqual(CHEM_LABS.map((l) => l.slug).sort());
    for (const [lab, lesson] of Object.entries(LAB_LESSON)) {
      expect(LAB_SUPPLIES[lab]).toBeDefined();
      expect(CONTENT.some((c) => c.slug === lesson)).toBe(true);
    }
  });
});
