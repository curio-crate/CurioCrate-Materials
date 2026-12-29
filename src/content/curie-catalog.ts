import { inArray } from "drizzle-orm";
import { brand } from "@/config/brand";
import { KITS, type KitSeed } from "@/content/kits";
import { CONTENT } from "@/content/lessons";
import type { DB } from "@/db";
import { curieKitCatalog, kits } from "@/db/schema";
import { LABS } from "@/lib/labs";

/*
 * The starting rows of the Curie.AI kit catalog (docs/curie-ai/plan.pdf, "Kit catalog"). Built only from facts that
 * are already in the repo: the kit lines (src/content/kits.ts), their lessons, labs and teacher guides
 * (src/content/lessons.ts, src/lib/labs.ts) and the Luminol SKU's hazard notes (src/db/seed.ts). Nothing here is
 * new chemistry. Staff own the catalog from then on and correct it in Studio (/admin/curie-ai/catalog).
 *
 * Fields the repo doesn't say are left empty where the column allows it (group_size, units_per_kit) or set to a
 * conservative placeholder (lead_time_days); see CATALOG_GUESSES. Kits still in development are seeded as "draft",
 * which the Integrator never recommends (it only reads "active" rows), until staff switch them on.
 *
 * Insert-if-missing by kit_id only: a row staff have edited is never touched again.
 */

/** The placeholder fields staff should check in the catalog editor. Shown on the editor page. */
export const CATALOG_GUESSES = ["lead_time_days (10 days, the schema default: not stated anywhere in the repo)", "group_size and units_per_kit (left empty: not stated in the repo)", "class_periods for Circuits and Clean Water (the teacher guides' unit outlines, 4 lessons each)"] as const;

/** Only NGSS performance expectations (MS-PS1-2, 4-PS3-2, HS-ETS1-2) are match keys; DCIs and practices go to keywords. */
const isPe = (code: string) => /^(K|\d{1,2}|MS|HS)-[A-Z]+\d+-\d+$/.test(code);

type Fact = { kitId: string; subject: string; course: string; classPeriods: number; safetyLevel: string; safetyNotes: string; status: "active" | "draft" };

/** Per kit line, the catalog facts that need a reading of the content (each one cites where it comes from). */
const FACTS: Record<string, Fact> = {
  // Redox, catalysts, pH (kits.ts skills); MS-PS1-2. Six lessons in the teacher guide's pacing (A.0 to A.5).
  // Safety: the SKU's hazard notes (seed.ts) and the lessons' "Goggles and gloves" callout (lessons.ts).
  luminol: {
    kitId: "CHEM-001",
    subject: "Chemistry",
    course: "Middle school science (grades 6–8)",
    classPeriods: 6,
    safetyLevel: "Goggles and gloves",
    safetyNotes:
      "3% hydrogen peroxide, sodium carbonate, luminol, copper sulfate. Goggles on first, then gloves, before any vial opens. Used solutions go down the sink with the cold tap running. Skin: rinse 1 minute. Eye: rinse 15 minutes and tell the teacher. Copper never goes in Beaker T.",
    status: "active",
  },
  // Energy transfer by electric currents (4-PS3-2, 4-PS3-4). Four lessons in the teacher guide's unit outline.
  // The repo has no safety notes for this kit yet.
  circuits: {
    kitId: "PHYS-001",
    subject: "Physical Science",
    course: "Elementary science (grades 4–5)",
    classPeriods: 4,
    safetyLevel: "Not reviewed yet",
    safetyNotes: "No safety notes on file for this kit yet. Check the teacher guide.",
    status: "draft",
  },
  // Engineering design (HS-ETS1-2, HS-ETS1-3) and human impact (HS-ESS3-4). Four lessons in the teacher guide's
  // unit outline. Safety: the teacher guide's one line.
  "clean-water": {
    kitId: "ENGR-001",
    subject: "Engineering",
    course: "High school science (grades 9–10)",
    classPeriods: 4,
    safetyLevel: "Not reviewed yet",
    safetyNotes: "Sample water packets are clay and food coloring only. Nobody drinks filtered water.",
    status: "draft",
  },
};

/** Links only when the site's address is https (the catalog editor accepts nothing else). */
const site = () => (brand.domains.app.startsWith("https://") ? brand.domains.app.replace(/\/+$/, "") : null);

export type CatalogSeed = Omit<typeof curieKitCatalog.$inferInsert, "kitRef" | "createdAt" | "updatedAt"> & { kitSlug: string };

/** The seed rows, without the platform kit link (that needs the database). Pure, for tests and the editor. */
export function catalogSeedRows(): CatalogSeed[] {
  const base = site();
  return KITS.flatMap((k: KitSeed) => {
    const f = FACTS[k.slug];
    if (!f) return [];
    const lessons = CONTENT.filter((c) => c.kit === k.slug && (c.type === "instructions" || c.type === "lab"));
    const lab = LABS.find((l) => l.kit === k.slug);
    const guide = CONTENT.find((c) => c.kit === k.slug && c.type === "pdf" && c.slug.endsWith("-teacher-guide"));
    return [
      {
        kitSlug: k.slug,
        kitId: f.kitId,
        name: k.name,
        summary: k.description,
        subject: f.subject,
        course: f.course,
        ngssPe: k.ngss.filter(isPe),
        topics: k.skills,
        keywords: [...new Set([k.shortName, ...k.ngss.filter((c) => !isPe(c)), ...lessons.map((c) => c.title)])],
        classPeriods: f.classPeriods,
        groupSize: null,
        unitsPerKit: null,
        prerequisites: [],
        safetyLevel: f.safetyLevel,
        safetyNotes: f.safetyNotes,
        onlineLabUrl: base && lab ? `${base}/labs/${lab.slug}` : null,
        teacherGuideUrl: base && guide ? `${base}/lessons/${guide.slug}` : null,
        leadTimeDays: 10,
        status: f.status,
        updatedBy: "seed",
      },
    ];
  });
}

/** Idempotent: inserts catalog rows that don't exist yet (keyed by kit_id), linked to the platform kit by slug. */
export async function ensureCurieCatalog(db: DB) {
  const rows = catalogSeedRows();
  if (!rows.length) return;
  const platform = await db.select({ id: kits.id, slug: kits.slug }).from(kits).where(inArray(kits.slug, rows.map((r) => r.kitSlug)));
  const ref = new Map(platform.map((k) => [k.slug, k.id]));
  await db
    .insert(curieKitCatalog)
    .values(rows.map(({ kitSlug, ...r }) => ({ ...r, kitRef: ref.get(kitSlug) ?? null })))
    .onConflictDoNothing({ target: curieKitCatalog.kitId });
}
