import "server-only";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db, type Tx } from "@/db";
import { adminUsers, contentItems, kits, labPublications, teachers } from "@/db/schema";
import { can } from "../auth/roles";
import { slugify } from "../cms";
import { LABS } from "../labs";
import type { StudioActor } from "../studio-audit";
import { cleanNote, emailDesigner, fail, logStaff, UUID, type Fail, type Result } from "./designers";
import type { LabSpec } from "./spec";

// Labs that are live for teachers and students. Approving a submission writes the approved version here and gives it a
// normal library item, so the library, class switches, access rules, progress and results treat it like any other lab.

export const TIERS = ["free", "kit_owner", "subscription"] as const;
export type Tier = (typeof TIERS)[number];
export type PublishOptions = { tier?: string; kitId?: string | null };

const isTier = (t: unknown): t is Tier => TIERS.includes(t as Tier);
/** The NGSS codes a lab lists, in the form the library filters by. */
const ngssOf = (spec: LabSpec) => [...new Set(spec.standards.filter((s) => s.framework === "NGSS").map((s) => s.code.trim().toUpperCase()).filter((c) => /^[A-Z0-9.-]{2,20}$/.test(c)))].slice(0, 30);

/** An address no built-in lab, library item or other published lab uses. */
async function freeSlug(tx: Tx, title: string) {
  const reserved = new Set<string>(LABS.flatMap((l) => [l.slug, l.contentSlug]));
  const base = slugify(title).slice(0, 60).replace(/-+$/, "") || "lab";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (reserved.has(slug)) continue;
    const [[a], [b]] = [await tx.select({ id: contentItems.id }).from(contentItems).where(or(eq(contentItems.slug, slug), eq(contentItems.labSlug, slug))).limit(1), await tx.select({ id: labPublications.id }).from(labPublications).where(eq(labPublications.slug, slug)).limit(1)];
    if (!a && !b) return slug;
  }
}

/**
 * Makes this version the one students open. A lab published before keeps its address, its library item, its class
 * switches and everyone's progress; only the version changes. Runs inside the approval's transaction.
 */
export async function putLive(tx: Tx, actor: StudioActor, s: { projectId: string; designerId: string; submissionId: string; version: number; spec: LabSpec }, opts: PublishOptions): Promise<{ ok: true; slug: string } | Fail> {
  if (opts.tier !== undefined && !isTier(opts.tier)) return fail("Choose who can open it.");
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lab_publications.slug'))`); // two approvals at once can't pick the same address
  const [pub] = await tx.select().from(labPublications).where(eq(labPublications.projectId, s.projectId)).for("update");
  const [item] = pub?.contentId ? await tx.select().from(contentItems).where(eq(contentItems.id, pub.contentId)) : [];
  const kitId = opts.kitId === undefined ? (item?.kitId ?? null) : opts.kitId || null;
  const requiredTier: Tier = opts.tier ?? item?.requiredTier ?? "free";
  if (kitId && (!UUID.test(kitId) || !(await tx.select({ id: kits.id }).from(kits).where(eq(kits.id, kitId))).length)) return fail("That kit no longer exists.");
  if (requiredTier === "kit_owner" && !kitId) return fail("Choose the kit it belongs to, or let everyone open it.");
  const slug = pub?.slug ?? (await freeSlug(tx, s.spec.title));
  const fields = { kitId, title: s.spec.title, summary: s.spec.summary || s.spec.bigIdea, minutes: s.spec.minutes, ngss: ngssOf(s.spec), requiredTier, isSample: requiredTier === "free", state: "published", type: "lab" as const, labSlug: slug };
  let contentId = item?.id;
  if (contentId) await tx.update(contentItems).set(fields).where(eq(contentItems.id, contentId));
  else {
    const [c] = await tx.insert(contentItems).values({ ...fields, slug: pub ? await freeSlug(tx, s.spec.title) : slug, sortOrder: 5000, createdById: actor.adminId }).returning({ id: contentItems.id });
    contentId = c.id;
  }
  const live = { designerId: s.designerId, submissionId: s.submissionId, contentId, version: s.version, spec: s.spec, live: true, approvedById: actor.adminId, approvedAt: new Date(), unpublishedAt: null, unpublishedById: null, unpublishedNote: "" };
  if (pub) await tx.update(labPublications).set(live).where(eq(labPublications.id, pub.id));
  else await tx.insert(labPublications).values({ slug, projectId: s.projectId, ...live });
  return { ok: true, slug };
}

/** Takes a lab away from teachers and students at once. Class switches, progress and results are kept. */
export async function unpublish(actor: StudioActor, publicationId: string, reason: string): Promise<Result<{ title: string }>> {
  if (!can(actor.role, "labs_approve")) return fail("Your role can't unpublish labs.");
  const why = cleanNote(reason);
  if (why.length < 3) return fail("Write the reason. The designer sees it.");
  if (!UUID.test(publicationId)) return fail("That lab no longer exists.");
  const d = await db();
  const r = await d.transaction(async (tx) => {
    const [p] = await tx.select().from(labPublications).where(eq(labPublications.id, publicationId)).for("update");
    if (!p) return fail("That lab no longer exists.");
    if (!p.live) return fail("It is already unpublished.");
    await tx.update(labPublications).set({ live: false, unpublishedAt: new Date(), unpublishedById: actor.adminId, unpublishedNote: why }).where(eq(labPublications.id, p.id));
    if (p.contentId) await tx.update(contentItems).set({ state: "draft" }).where(eq(contentItems.id, p.contentId));
    await logStaff(tx, actor, "labs.unpublished", "lab_publication", p.id, { slug: p.slug, version: p.version, note: why });
    return { ok: true as const, title: p.spec.title, designerId: p.designerId, projectId: p.projectId };
  });
  if (!r.ok) return r;
  if (r.designerId) await emailDesigner(r.designerId, `“${r.title}” was unpublished`, `Reason: ${why}\n\nClass progress was kept. You can fix it and submit it for publishing again.`, r.projectId ? `/playground/${r.projectId}` : "/playground");
  return { ok: true, title: r.title };
}

/** The published lab at this address, with its library item, or null when there is none or it is unpublished. */
export const getLiveLab = cache(async (slug: string) => {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const d = await db();
  const [r] = await d
    .select({ slug: labPublications.slug, spec: labPublications.spec, version: labPublications.version, contentSlug: contentItems.slug })
    .from(labPublications)
    .innerJoin(contentItems, eq(contentItems.id, labPublications.contentId))
    .where(and(eq(labPublications.slug, slug), eq(labPublications.live, true)));
  return r ?? null;
});

/** Titles for the results tables: built-in labs and published ones, unpublished ones included. */
export async function labTitles(slugs: string[]) {
  const out = new Map<string, string>(LABS.filter((l) => slugs.includes(l.slug)).map((l) => [l.slug, l.title]));
  const rest = [...new Set(slugs)].filter((s) => !out.has(s));
  if (!rest.length) return out;
  const d = await db();
  const rows = await d.select({ slug: labPublications.slug, title: sql<string>`${labPublications.spec}->>'title'` }).from(labPublications).where(inArray(labPublications.slug, rest));
  for (const r of rows) out.set(r.slug, r.title);
  return out;
}

/** Studio: every lab that is or was live. */
export async function listPublications() {
  const d = await db();
  return d
    .select({
      id: labPublications.id,
      slug: labPublications.slug,
      title: sql<string>`${labPublications.spec}->>'title'`,
      version: labPublications.version,
      live: labPublications.live,
      approvedAt: labPublications.approvedAt,
      approvedBy: adminUsers.name,
      unpublishedAt: labPublications.unpublishedAt,
      unpublishedNote: labPublications.unpublishedNote,
      submissionId: labPublications.submissionId,
      designer: teachers.name,
      tier: contentItems.requiredTier,
      kit: kits.shortName,
    })
    .from(labPublications)
    .leftJoin(adminUsers, eq(adminUsers.id, labPublications.approvedById))
    .leftJoin(teachers, eq(teachers.id, labPublications.designerId))
    .leftJoin(contentItems, eq(contentItems.id, labPublications.contentId))
    .leftJoin(kits, eq(kits.id, contentItems.kitId))
    .orderBy(desc(labPublications.live), desc(labPublications.approvedAt));
}
