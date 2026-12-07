import { eq } from "drizzle-orm";
import { KITS } from "@/content/kits";
import { CONTENT, cuesFor } from "@/content/lessons";
import { ensureCurieCatalog } from "@/content/curie-catalog";
import type { DB } from "./index";
import { adminUsers, channelMembers, channels, contentItems, entities, kitParts, kits, kitVersions, priceBookPrices, priceBooks, programs, skus } from "./schema";
import { PUBLIC_CHANNELS } from "@/lib/team/shared";
import { brand } from "../config/brand";

/** The three public channels every Studio account is in. Safe to call any time (also run by migration 0009). */
export async function ensureDefaultChannels(db: DB) {
  await db
    .insert(channels)
    .values(PUBLIC_CHANNELS.map((c) => ({ id: c.id, kind: "public", name: c.label, topic: c.hint, purpose: c.purpose })))
    .onConflictDoNothing();
  const people = await db.select({ id: adminUsers.id }).from(adminUsers);
  if (people.length) await db.insert(channelMembers).values(PUBLIC_CHANNELS.flatMap((c) => people.map((p) => ({ channelId: c.id, adminId: p.id })))).onConflictDoNothing();
}

/** Idempotent catalog seed: inserts kits, kit versions and content that do not exist yet (matched by slug). */
export async function ensureSeeded(db: DB) {
  await ensureDefaultChannels(db);
  const existing = await db.select({ slug: kits.slug, id: kits.id }).from(kits);
  const kitIds = new Map(existing.map((k) => [k.slug, k.id]));
  const versionIds = new Map<string, string>();

  for (const [i, k] of KITS.entries()) {
    if (!kitIds.has(k.slug)) {
      const [row] = await db
        .insert(kits)
        .values({
          slug: k.slug, name: k.name, shortName: k.shortName, code: k.code, gradeBand: k.gradeBand,
          gradeMin: k.gradeMin, gradeMax: k.gradeMax, tagline: k.tagline, description: k.description,
          status: k.status, stage: "launched", accent: k.accent, inTheBox: k.inTheBox, skills: k.skills, ngss: k.ngss, sortOrder: i,
        })
        .returning({ id: kits.id });
      kitIds.set(k.slug, row.id);
      if (k.inTheBox.length) await db.insert(kitParts).values(k.inTheBox.map((name, n) => ({ kitId: row.id, name, sortOrder: n + 1 })));
    }
    const kitId = kitIds.get(k.slug)!;
    const [v] = await db.select().from(kitVersions).where(eq(kitVersions.kitId, kitId));
    if (v) versionIds.set(k.slug, v.id);
    else {
      const [row] = await db.insert(kitVersions).values({ kitId, version: k.version, notes: k.versionNotes }).returning({ id: kitVersions.id });
      versionIds.set(k.slug, row.id);
    }
  }

  const have = new Map((await db.select({ slug: contentItems.slug, id: contentItems.id }).from(contentItems)).map((c) => [c.slug, c.id]));
  // Parents first so children can reference them.
  const ordered = [...CONTENT].sort((a, b) => Number(!!a.parent) - Number(!!b.parent));
  for (const [i, c] of ordered.entries()) {
    if (have.has(c.slug)) continue;
    const cues = c.narration ? cuesFor(c.narration) : null;
    const [row] = await db
      .insert(contentItems)
      .values({
        kitId: c.kit ? kitIds.get(c.kit)! : null,
        kitVersionId: c.kit ? versionIds.get(c.kit)! : null,
        parentId: c.parent ? have.get(c.parent)! : null,
        slug: c.slug, type: c.type, title: c.title, summary: c.summary, requiredTier: c.tier,
        isSample: !!c.sample, minutes: c.minutes ?? null, ngss: c.ngss ?? [], body: c.body ?? [],
        section: c.section ?? null, sortOrder: CONTENT.indexOf(c) ?? i,
        fileKey: c.pdf ? `files/${c.slug}.pdf` : null,
        fileName: c.pdf ? `${c.slug}.pdf` : null,
        videoAssetId: c.narration ? `local:${c.slug}` : null,
        videoDurationSec: cues ? Math.ceil(cues[cues.length - 1].end) : null,
        captions: cues,
        labSlug: c.labSlug ?? null,
      })
      .returning({ id: contentItems.id });
    have.set(c.slug, row.id);
  }
  await ensureStoreSeeded(db);
  await ensureCurieCatalog(db);
}

/**
 * Store and pilot starting data (brief v2 §0 defaults; founders confirm the [CONFIRM] fields in Studio).
 * Insert-if-missing by key only: never changes a row that already exists.
 */
export async function ensureStoreSeeded(db: DB) {
  await db
    .insert(entities)
    .values([
      { key: "ckf", legalName: "Connect Key Foundation", displayName: "Connect Key Foundation", address: "[CONFIRM: mailing address]", ein: "[CONFIRM: EIN]", taxStatus: "nonprofit", supportEmail: "contact@curiocrate.org", stripeKeyEnv: "STRIPE_SECRET_KEY_CKF", stripeWebhookEnv: "STRIPE_WEBHOOK_SECRET_CKF", termsVersion: "2026-11-11", privacyVersion: "2026-11-11", signerName: "[CONFIRM: name]", signerTitle: "[CONFIRM: title]", isDefault: true, active: true },
      { key: "company", legalName: "[CONFIRM: company legal name]", displayName: `${brand.shortName}`, taxStatus: "for_profit", stripeKeyEnv: "STRIPE_SECRET_KEY_COMPANY", stripeWebhookEnv: "STRIPE_WEBHOOK_SECRET_COMPANY", isDefault: false, active: false },
    ])
    .onConflictDoNothing();
  await db.insert(priceBooks).values([{ key: "list", name: "List price" }, { key: "pilot-2027", name: "ABC Unified pilot 2027" }, { key: "founding", name: "Founding School (pilot schools, year one)" }]).onConflictDoNothing();
  await db
    .insert(skus)
    .values([
      { key: "SUB-TEACHER", kind: "subscription", name: "Teacher plan (one year)", unit: "year" },
      { key: "SUB-SCHOOL", kind: "subscription", name: "School plan (one year)", unit: "year" },
      { key: "SUB-DISTRICT", kind: "subscription", name: "District plan (one year)", unit: "year" },
    ])
    .onConflictDoNothing();
  const [lum] = await db.select({ id: kits.id }).from(kits).where(eq(kits.slug, "luminol"));
  await db.insert(skus).values({ key: "LMN-KIT", kind: "kit", kitId: lum?.id ?? null, name: "Luminol Forensics Kit", unit: "kit", hazardNotes: "3% hydrogen peroxide, sodium carbonate, luminol, copper sulfate. Goggles and gloves." }).onConflictDoNothing();
  await db.insert(skus).values({ key: "LMN-REFILL", kind: "refill", kitId: lum?.id ?? null, name: "Luminol refill (one run)", unit: "refill", hazardNotes: "3% hydrogen peroxide, sodium carbonate, luminol, copper sulfate. Goggles and gloves." }).onConflictDoNothing();
  const [sku] = await db.select().from(skus).where(eq(skus.key, "LMN-KIT"));
  const [refill] = await db.select().from(skus).where(eq(skus.key, "LMN-REFILL"));
  const books = await db.select().from(priceBooks);
  const book = (k: string) => books.find((b) => b.key === k)!;
  await db
    .insert(priceBookPrices)
    .values([
      { priceBookId: book("pilot-2027").id, skuId: sku.id, unitCents: 450 },
      { priceBookId: book("list").id, skuId: sku.id, unitCents: 450 }, // [CONFIRM: list price]
      { priceBookId: book("pilot-2027").id, skuId: refill.id, unitCents: 300 }, // [CONFIRM: refill price]
      { priceBookId: book("list").id, skuId: refill.id, unitCents: 300 }, // [CONFIRM: refill price]
    ])
    .onConflictDoNothing();
  const subs = await db.select().from(skus).where(eq(skus.kind, "subscription"));
  const subPrice: Record<string, number> = { "SUB-TEACHER": 7900, "SUB-SCHOOL": 69000, "SUB-DISTRICT": 490000 };
  const booksNow = await db.select().from(priceBooks);
  const list = booksNow.find((b) => b.key === "list")!;
  const founding = booksNow.find((b) => b.key === "founding")!;
  await db
    .insert(priceBookPrices)
    .values(subs.flatMap((x) => [{ priceBookId: list.id, skuId: x.id, unitCents: subPrice[x.key] }, { priceBookId: founding.id, skuId: x.id, unitCents: Math.round(subPrice[x.key] / 2) }]))
    .onConflictDoNothing();
  const [ckf] = await db.select().from(entities).where(eq(entities.key, "ckf"));
  await db
    .insert(programs)
    .values({
      key: "abc-unified-luminol-2027", name: "ABC Unified Luminol Pilot 2027", entityId: ckf.id, priceBookId: book("pilot-2027").id, skuId: sku.id,
      freePerSchool: 33, maxPaidPerSchool: 67, planGrant: "school", planUntil: new Date("2027-06-30T23:59:59-07:00"),
      startsAt: new Date("2027-01-04T00:00:00-08:00"), endsAt: new Date("2027-06-30T23:59:59-07:00"),
      orderOpensAt: new Date("2027-01-04T00:00:00-08:00"), orderClosesAt: new Date("2027-03-31T23:59:59-07:00"),
    })
    .onConflictDoNothing();
}
