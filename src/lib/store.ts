import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, entities, kits, organizations, priceBookPrices, priceBooks, programSchools, programs, quotes, skus, teachers } from "@/db/schema";
import { grantKitAccess } from "./entitlements";

// The store (brief v2, Phase 1): quotes a school can raise a PO against, from the right seller, priced from a price
// book, using up the school's free pilot allocation first. Money is integer cents everywhere.

export const QUOTE_VALID_DAYS = 30;
export const SHIPPING_CENTS = 0; // [CONFIRM] pilot shipping is included

/**
 * Prices a kit order. Free units come first (up to what the program has left for this school), the rest are paid at
 * the price book's unit price, and a program can cap paid units per school. Pure, so it's unit-tested.
 */
export function priceOrder(input: { quantity: number; unitCents: number; freeLeft: number; paidCapLeft: number | null; taxBps?: number; shippingCents?: number }) {
  const quantity = Math.max(0, Math.floor(input.quantity));
  const freeUnits = Math.min(quantity, Math.max(0, input.freeLeft));
  let paidUnits = quantity - freeUnits;
  const capped = input.paidCapLeft !== null && paidUnits > input.paidCapLeft;
  if (input.paidCapLeft !== null) paidUnits = Math.min(paidUnits, Math.max(0, input.paidCapLeft));
  const subtotalCents = paidUnits * input.unitCents;
  const taxCents = Math.round((subtotalCents * (input.taxBps ?? 0)) / 10_000);
  const shippingCents = input.shippingCents ?? 0;
  return { quantity: freeUnits + paidUnits, freeUnits, paidUnits, capped, unitCents: input.unitCents, subtotalCents, taxCents, shippingCents, totalCents: subtotalCents + taxCents + shippingCents };
}

export const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What a school can order for a kit right now: the seller, the price, its pilot allocation if it's in one. */
export async function offerFor(orgId: string | null, kitSlug: string, now = new Date()) {
  const d = await db();
  const [sku] = await d.select({ sku: skus, kit: kits }).from(skus).innerJoin(kits, eq(skus.kitId, kits.id)).where(and(eq(kits.slug, kitSlug), eq(skus.kind, "kit"), eq(skus.active, true)));
  if (!sku) return null;
  const pilot = orgId
    ? (
        await d
          .select({ program: programs, school: programSchools })
          .from(programSchools)
          .innerJoin(programs, eq(programSchools.programId, programs.id))
          .where(and(eq(programSchools.orgId, orgId), eq(programs.skuId, sku.sku.id)))
      )[0] ?? null
    : null;
  const pilotOpen = !!pilot && now >= pilot.program.orderOpensAt && now <= pilot.program.orderClosesAt;
  const bookKey = pilot ? null : "list";
  const [price] = await d
    .select({ unitCents: priceBookPrices.unitCents, bookId: priceBooks.id })
    .from(priceBookPrices)
    .innerJoin(priceBooks, eq(priceBookPrices.priceBookId, priceBooks.id))
    .where(and(eq(priceBookPrices.skuId, sku.sku.id), pilot ? eq(priceBooks.id, pilot.program.priceBookId) : eq(priceBooks.key, bookKey!)));
  const [entity] = pilot ? await d.select().from(entities).where(eq(entities.id, pilot.program.entityId)) : await d.select().from(entities).where(and(eq(entities.isDefault, true), eq(entities.active, true)));
  if (!price || !entity) return null;
  return {
    sku: sku.sku,
    kit: sku.kit,
    entity,
    unitCents: price.unitCents,
    priceBookId: price.bookId,
    pilot: pilot && {
      program: pilot.program,
      open: pilotOpen,
      freeLeft: pilot.school.freeUnits - pilot.school.freeUsed,
      paidLeft: pilot.program.maxPaidPerSchool - pilot.school.paidOrdered,
    },
  };
}

async function nextQuoteNumber(year: number) {
  const d = await db();
  const [{ n }] = await d.select({ n: sql<number>`count(*)::int` }).from(quotes).where(sql`${quotes.number} like ${`Q-${year}-%`}`);
  return `Q-${year}-${String(n + 1).padStart(4, "0")}`;
}

export async function createQuote(teacherId: string, kitSlug: string, quantity: number, payment: "po" | "card") {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) throw new Error("Choose your school first.");
  const offer = await offerFor(t.orgId, kitSlug);
  if (!offer) throw new Error("This kit can't be ordered yet.");
  if (offer.pilot && !offer.pilot.open) throw new Error("Pilot ordering is closed right now.");
  const p = priceOrder({ quantity, unitCents: offer.unitCents, freeLeft: offer.pilot ? offer.pilot.freeLeft : 0, paidCapLeft: offer.pilot ? offer.pilot.paidLeft : null, shippingCents: SHIPPING_CENTS });
  if (p.quantity < 1) throw new Error("Nothing left to order for your school in this pilot.");
  const now = new Date();
  const [q] = await d
    .insert(quotes)
    .values({
      number: await nextQuoteNumber(now.getUTCFullYear()),
      entityId: offer.entity.id,
      orgId: t.orgId,
      programId: offer.pilot?.program.id ?? null,
      teacherId,
      skuId: offer.sku.id,
      quantity: p.quantity,
      freeUnits: p.freeUnits,
      unitCents: p.unitCents,
      subtotalCents: p.subtotalCents,
      shippingCents: p.shippingCents,
      taxCents: p.taxCents,
      totalCents: p.totalCents,
      payment,
      validUntil: new Date(now.getTime() + QUOTE_VALID_DAYS * 86400_000),
    })
    .returning();
  await d.insert(auditLog).values({ actorTeacherId: teacherId, actorEmail: t.email, action: "quote.create", targetType: "quote", targetId: q.id, orgId: t.orgId, details: { number: q.number, quantity: q.quantity, totalCents: q.totalCents } });
  return q;
}

/** A quote with everything its page and PDF need. Teachers only see quotes for their own school. */
export async function getQuote(id: string, orgId: string | null) {
  const d = await db();
  const [row] = await d
    .select({ q: quotes, entity: entities, org: organizations, sku: skus })
    .from(quotes)
    .innerJoin(entities, eq(quotes.entityId, entities.id))
    .innerJoin(skus, eq(quotes.skuId, skus.id))
    .leftJoin(organizations, eq(quotes.orgId, organizations.id))
    .where(eq(quotes.id, id));
  if (!row) return null;
  if (orgId !== "*" && row.q.orgId !== orgId) return null;
  return row;
}

export async function quotesForOrg(orgId: string) {
  const d = await db();
  return d.select().from(quotes).where(eq(quotes.orgId, orgId)).orderBy(desc(quotes.createdAt));
}

export async function attachPo(quoteId: string, orgId: string, poNumber: string, fileKey: string | null) {
  const d = await db();
  const [q] = await d
    .update(quotes)
    .set({ poNumber: poNumber.trim().slice(0, 60), poFileKey: fileKey, status: "po_received" })
    .where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId), sql`${quotes.status} in ('sent', 'po_received')`))
    .returning();
  return q ?? null;
}

/**
 * Staff approve a quote: the school's free and paid counts move, and the kit is attached to the whole school (no codes
 * to type: every teacher there gets the lessons and the full lab). Shipping on approval, not payment, as schools expect.
 */
export async function approveQuote(admin: { adminId: string; email: string }, quoteId: string) {
  const d = await db();
  return d.transaction(async (tx) => {
    const [q] = await tx.update(quotes).set({ status: "approved", approvedAt: new Date(), approvedByAdminId: admin.adminId }).where(and(eq(quotes.id, quoteId), sql`${quotes.status} in ('sent', 'po_received')`)).returning();
    if (!q) return null;
    if (q.programId && q.orgId)
      await tx
        .update(programSchools)
        .set({ freeUsed: sql`${programSchools.freeUsed} + ${q.freeUnits}`, paidOrdered: sql`${programSchools.paidOrdered} + ${q.quantity - q.freeUnits}` })
        .where(and(eq(programSchools.programId, q.programId), eq(programSchools.orgId, q.orgId)));
    await tx.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "quote.approve", targetType: "quote", targetId: q.id, orgId: q.orgId, details: { number: q.number } });
    return q;
  }).then(async (q) => {
    if (q?.orgId) {
      const [sku] = await d.select().from(skus).where(eq(skus.id, q.skuId));
      if (sku?.kitId) await grantKitAccess({ teacherId: null, email: admin.email }, q.orgId, sku.kitId, `Quote ${q.number} approved`);
    }
    return q;
  });
}
