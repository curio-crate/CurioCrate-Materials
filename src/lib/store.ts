import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, entities, kitUnits, kits, organizations, priceBookPrices, priceBooks, programSchools, programs, quotes, skus, teachers } from "@/db/schema";
import { stripeFor } from "./entity-stripe";
import { dollars, priceOrder } from "./pricing";
import { track } from "./events";
import { sendEmail } from "./team/email";
import { grantKitAccess } from "./entitlements";
import { brand } from "@/config/brand";

// The store (brief v2, Phase 1): quotes a school can raise a PO against, from the right seller, priced from a price
// book, using up the school's free pilot allocation first. Money is integer cents everywhere.

export const QUOTE_VALID_DAYS = 30;
export const SHIPPING_CENTS = 0; // [CONFIRM] pilot shipping is included

export { dollars, priceOrder };

/** What a school can order for a kit right now: the seller, the price, its pilot allocation if it's in one. */
export async function offerFor(orgId: string | null, kitSlug: string, now = new Date(), item: "kit" | "refill" = "kit") {
  const d = await db();
  const [sku] = await d.select({ sku: skus, kit: kits }).from(skus).innerJoin(kits, eq(skus.kitId, kits.id)).where(and(eq(kits.slug, kitSlug), eq(skus.kind, item), eq(skus.active, true)));
  if (!sku) return null;
  const pilot = orgId
    ? (
        await d
          .select({ program: programs, school: programSchools })
          .from(programSchools)
          .innerJoin(programs, eq(programSchools.programId, programs.id))
          .where(and(eq(programSchools.orgId, orgId), eq(programs.skuId, item === "kit" ? sku.sku.id : (await d.select({ id: skus.id }).from(skus).where(and(eq(skus.kitId, sku.kit.id), eq(skus.kind, "kit"))))[0]?.id ?? sku.sku.id)))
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
    // The pilot's free kits are an allocation staff ship on their own; orders are paid only (brief §4.2), capped at
    // what's left of the school's paid limit. Refills use the pilot's prices but not the kit cap.
    pilot: pilot && {
      program: pilot.program,
      open: pilotOpen,
      freeLeft: 0,
      paidLeft: item === "kit" ? pilot.program.maxPaidPerSchool - pilot.school.paidOrdered : Number.MAX_SAFE_INTEGER,
      freeKits: pilot.school.freeUnits,
      paidOrdered: pilot.school.paidOrdered,
      kitCount: pilot.school.freeUnits + pilot.school.paidOrdered,
    },
  };
}

async function nextQuoteNumber(year: number) {
  const d = await db();
  const [{ n }] = await d.select({ n: sql<number>`count(*)::int` }).from(quotes).where(sql`${quotes.number} like ${`Q-${year}-%`}`);
  return `Q-${year}-${String(n + 1).padStart(4, "0")}`;
}

export async function createQuote(teacherId: string, kitSlug: string, quantity: number, payment: "po" | "card", item: "kit" | "refill" = "kit") {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) throw new Error("Choose your school first.");
  const offer = await offerFor(t.orgId, kitSlug, new Date(), item);
  if (!offer) throw new Error("This can't be ordered yet.");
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
  await track(item === "refill" ? "refill_ordered" : "quote_created", { teacherId, orgId: t.orgId }, { quantity: q.quantity, totalCents: q.totalCents });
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
  if (q) await track("po_uploaded", { teacherId: q.teacherId, orgId }, { quote: q.number });
  return q ?? null;
}

/**
 * Staff approve a quote: the school's free and paid counts move, and the kit is attached to the whole school (no codes
 * to type: every teacher there gets the lessons and the full lab). Shipping on approval, not payment, as schools expect.
 */
export async function approveQuote(admin: { adminId: string | null; email: string }, quoteId: string, opts: { invoice?: boolean } = {}) {
  const d = await db();
  return d.transaction(async (tx) => {
    const [q] = await tx.update(quotes).set({ status: "approved", approvedAt: new Date(), approvedByAdminId: admin.adminId }).where(and(eq(quotes.id, quoteId), sql`${quotes.status} in ('sent', 'po_received')`)).returning();
    if (!q) return null;
    const [qsku] = await tx.select().from(skus).where(eq(skus.id, q.skuId));
    if (q.programId && q.orgId && qsku?.kind === "kit")
      await tx
        .update(programSchools)
        .set({ freeUsed: sql`${programSchools.freeUsed} + ${q.freeUnits}`, paidOrdered: sql`${programSchools.paidOrdered} + ${q.quantity - q.freeUnits}` })
        .where(and(eq(programSchools.programId, q.programId), eq(programSchools.orgId, q.orgId)));
    await tx.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "quote.approve", targetType: "quote", targetId: q.id, orgId: q.orgId, details: { number: q.number } });
    return q;
  }).then(async (q) => {
    if (q?.orgId) {
      const [sku] = await d.select().from(skus).where(eq(skus.id, q.skuId));
      if (sku?.kind === "subscription") await (await import("./plan-sales")).grantPlanFromQuote(q, sku.key);
      if (sku?.kitId && sku.kind === "kit") await grantKitAccess({ teacherId: null, email: admin.email }, q.orgId, sku.kitId, `Quote ${q.number} approved`);
    }
    if (q && opts.invoice !== false && !q.paidAt) await sendInvoice(q.id).catch((e) => console.error("invoice failed", q.number, e));
    return q;
  });
}

// ---------- Payment, invoices and fulfilment ----------

/** Card payment for a quote, on the quote's own seller's Stripe account. Null when that seller has no card setup. */
export async function startCardCheckout(quoteId: string, orgId: string, origin: string) {
  const row = await getQuote(quoteId, orgId);
  if (!row || row.q.status === "approved" || row.q.status === "cancelled" || row.q.paidAt) return null;
  const s = stripeFor(row.entity);
  if (!s) return null;
  const session = await s.checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: row.q.totalCents, product_data: { name: `${row.q.number}: ${row.q.quantity} × ${row.sku.name}` } } }],
    metadata: { kind: "quote", quoteId: row.q.id, entity: row.entity.key },
    success_url: `${origin}/quotes/${row.q.id}?paid=1`,
    cancel_url: `${origin}/quotes/${row.q.id}`,
  });
  const d = await db();
  await d.update(quotes).set({ stripeSessionId: session.id }).where(eq(quotes.id, row.q.id));
  return session.url;
}

/** A card payment came in (from the seller's own webhook): mark it paid and approve it, which ships it. */
export async function markQuotePaid(quoteId: string, sessionId: string) {
  const d = await db();
  const [q] = await d.update(quotes).set({ paidAt: new Date() }).where(and(eq(quotes.id, quoteId), eq(quotes.stripeSessionId, sessionId), sql`${quotes.paidAt} is null`)).returning();
  if (!q) return null;
  await track("order_paid", { teacherId: q.teacherId, orgId: q.orgId }, { quote: q.number, totalCents: q.totalCents });
  return approveQuote({ adminId: null, email: "stripe" }, q.id, { invoice: false });
}

/** After a PO is approved: a Stripe invoice from the seller (net 30), sent to the teacher who made the quote. */
export async function sendInvoice(quoteId: string) {
  const row = await getQuote(quoteId, "*");
  if (!row || row.q.paidAt || row.q.invoiceId || row.q.totalCents === 0) return null;
  const s = stripeFor(row.entity);
  if (!s) return null;
  const d = await db();
  const [t] = row.q.teacherId ? await d.select().from(teachers).where(eq(teachers.id, row.q.teacherId)) : [];
  const customer = await s.customers.create({ name: row.org?.name ?? undefined, email: t?.email, metadata: { orgId: row.q.orgId ?? "" } });
  await s.invoiceItems.create({ customer: customer.id, amount: row.q.totalCents, currency: "usd", description: `${row.q.number}: ${row.q.quantity} × ${row.sku.name}${row.q.poNumber ? ` (PO ${row.q.poNumber})` : ""}` });
  const inv = await s.invoices.create({ customer: customer.id, collection_method: "send_invoice", days_until_due: 30, metadata: { kind: "quote", quoteId: row.q.id, entity: row.entity.key } });
  const sent = await s.invoices.sendInvoice((await s.invoices.finalizeInvoice(inv.id!)).id!);
  await d.update(quotes).set({ invoiceId: sent.id, invoiceUrl: sent.hosted_invoice_url ?? null }).where(eq(quotes.id, row.q.id));
  return sent.id;
}

const notify = async (quoteId: string, subject: string, text: string) => {
  const d = await db();
  const [q] = await d.select().from(quotes).where(eq(quotes.id, quoteId));
  const [t] = q?.teacherId ? await d.select().from(teachers).where(eq(teachers.id, q.teacherId)) : [];
  // The teacher who made the quote, and everyone whose cart lines went into this school order.
  const { orderParticipants } = await import("./school-orders");
  const to = new Set([...(t ? [t.email] : []), ...(await orderParticipants(quoteId))]);
  for (const email of to) await sendEmail({ to: email, subject, text });
};

/** Packing: staff scan or type each box's serial; those boxes are linked to this order and school. */
export async function packQuote(admin: { adminId: string | null; email: string }, quoteId: string, serials: string[]) {
  const d = await db();
  const [q] = await d.select().from(quotes).where(eq(quotes.id, quoteId));
  if (!q || q.status !== "approved") throw new Error("Approve the order before packing it.");
  const clean = [...new Set(serials.map((x) => x.trim().toUpperCase()).filter(Boolean))];
  const linked = clean.length ? await d.update(kitUnits).set({ status: "packed", quoteId: q.id, orgId: q.orgId }).where(and(inArray(kitUnits.serial, clean), eq(kitUnits.status, "in_stock"))).returning({ serial: kitUnits.serial }) : [];
  await d.update(quotes).set({ packedAt: new Date() }).where(eq(quotes.id, q.id));
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "quote.pack", targetType: "quote", targetId: q.id, orgId: q.orgId, details: { boxes: linked.length } });
  return { linked: linked.length, missing: clean.filter((s) => !linked.some((l) => l.serial === s)) };
}

export async function shipQuote(admin: { adminId: string | null; email: string }, quoteId: string, carrier: string, tracking: string) {
  const d = await db();
  const [q] = await d.update(quotes).set({ shippedAt: new Date(), carrier: carrier.trim().slice(0, 40), tracking: tracking.trim().slice(0, 80) }).where(and(eq(quotes.id, quoteId), eq(quotes.status, "approved"))).returning();
  if (!q) return null;
  await d.update(kitUnits).set({ status: "shipped" }).where(eq(kitUnits.quoteId, q.id));
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "quote.ship", targetType: "quote", targetId: q.id, orgId: q.orgId, details: { carrier, tracking } });
  await notify(q.id, `Your kits shipped (${q.number})`, `${q.quantity} kits are on the way. ${q.carrier ?? ""} tracking: ${q.tracking ?? ""}.\n\nWhen the box arrives: open one kit, check the list on page 14 of the Field Manual, and switch on the Luminol lessons for your class.`);
  return q;
}

export async function deliverQuote(admin: { adminId: string | null; email: string }, quoteId: string) {
  const d = await db();
  const [q] = await d.update(quotes).set({ deliveredAt: new Date() }).where(and(eq(quotes.id, quoteId), eq(quotes.status, "approved"))).returning();
  if (!q) return null;
  await d.update(kitUnits).set({ status: "delivered" }).where(eq(kitUnits.quoteId, q.id));
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "quote.deliver", targetType: "quote", targetId: q.id, orgId: q.orgId, details: {} });
  await notify(q.id, `Your kits arrived (${q.number})`, `Your ${q.quantity} kits were delivered. Everything is ready in your ${brand.shortName} home: create a class and switch on the first Luminol lesson.`);
  return q;
}

// ---------- Kit boxes and their codes ----------

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = (prefix: string) => `${prefix}-${Array.from({ length: 3 }, () => Array.from(randomBytes(4), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("")).join("-")}`;
export const hashCode = (code: string) => createHash("sha256").update(code.replace(/[^A-Z0-9]/gi, "").toUpperCase()).digest("hex");

/**
 * Makes a batch of boxes: random, non-sequential codes, stored hashed. Returns the codes ONCE (for the lid labels);
 * they can't be read back afterwards.
 */
export async function createKitBatch(admin: { adminId: string | null; email: string }, skuKey: string, count: number, batch: string) {
  const d = await db();
  const [sku] = await d.select({ sku: skus, kit: kits }).from(skus).leftJoin(kits, eq(skus.kitId, kits.id)).where(eq(skus.key, skuKey));
  if (!sku) throw new Error("Unknown product.");
  const n = Math.max(1, Math.min(2000, Math.floor(count)));
  const prefix = sku.kit?.code ?? "KIT";
  const [{ c }] = await d.select({ c: sql<number>`count(*)::int` }).from(kitUnits).where(eq(kitUnits.skuId, sku.sku.id));
  const rows = Array.from({ length: n }, (_, i) => ({ serial: `${prefix}-${String(c + i + 1).padStart(6, "0")}`, code: randomCode(prefix) }));
  for (let i = 0; i < rows.length; i += 500)
    await d.insert(kitUnits).values(rows.slice(i, i + 500).map((r) => ({ serial: r.serial, codeHash: hashCode(r.code), batch: batch.trim().slice(0, 40) || "batch", skuId: sku.sku.id })));
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "kit_units.batch", targetType: "sku", targetId: sku.sku.id, details: { count: n, batch } });
  return rows;
}

/** A teacher types the code from a box lid: the kit is attached to their whole school. */
export async function activateKitUnit(teacherId: string, rawCode: string) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) return { ok: false as const, reason: "no_school" as const };
  const [unit] = await d.select({ unit: kitUnits, kitId: skus.kitId }).from(kitUnits).innerJoin(skus, eq(kitUnits.skuId, skus.id)).where(eq(kitUnits.codeHash, hashCode(rawCode)));
  if (!unit || !unit.kitId) return { ok: false as const, reason: "not_found" as const };
  if (unit.unit.status === "active") return { ok: false as const, reason: "used" as const };
  await d.update(kitUnits).set({ status: "active", orgId: unit.unit.orgId ?? t.orgId, activatedByTeacherId: t.id, activatedAt: new Date() }).where(eq(kitUnits.id, unit.unit.id));
  await grantKitAccess({ teacherId: t.id, email: t.email }, t.orgId, unit.kitId, `Kit box ${unit.unit.serial}`);
  return { ok: true as const, kitId: unit.kitId, serial: unit.unit.serial };
}

/** The seller for new non-pilot sales and new subscriptions (CKF until separation day, then the company). */
export async function currentSeller() {
  const d = await db();
  const [e] = await d.select().from(entities).where(and(eq(entities.isDefault, true), eq(entities.active, true)));
  return e ?? null;
}

export async function listPrice(skuKey: string) {
  const d = await db();
  const [row] = await d
    .select({ cents: priceBookPrices.unitCents })
    .from(priceBookPrices)
    .innerJoin(priceBooks, eq(priceBookPrices.priceBookId, priceBooks.id))
    .innerJoin(skus, eq(priceBookPrices.skuId, skus.id))
    .where(and(eq(skus.key, skuKey), eq(priceBooks.key, "list")));
  return row?.cents ?? null;
}

/**
 * Refunds a paid order through the seller that sold it (its own Stripe account, even after separation day).
 * Card orders refund the Checkout payment; invoiced orders refund the invoice's payment.
 */
export async function refundQuote(admin: { adminId: string | null; email: string }, quoteId: string, reason: string) {
  const row = await getQuote(quoteId, "*");
  if (!row || !row.q.paidAt || row.q.status === "refunded") return { ok: false as const, error: "Only paid orders can be refunded, once." };
  const s = stripeFor(row.entity);
  if (!s) return { ok: false as const, error: `${row.entity.displayName} has no Stripe account set up.` };
  let paymentIntent: string | null = null;
  if (row.q.stripeSessionId) {
    const session = await s.checkout.sessions.retrieve(row.q.stripeSessionId);
    paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  } else if (row.q.invoiceId) {
    const inv = (await s.invoices.retrieve(row.q.invoiceId, { expand: ["payments"] })) as unknown as { payment_intent?: string | { id: string }; payments?: { data?: { payment?: { payment_intent?: string } }[] } };
    paymentIntent = typeof inv.payment_intent === "string" ? inv.payment_intent : (inv.payment_intent?.id ?? inv.payments?.data?.[0]?.payment?.payment_intent ?? null);
  }
  if (!paymentIntent) return { ok: false as const, error: "Couldn't find the payment for this order in Stripe." };
  const refund = await s.refunds.create({ payment_intent: paymentIntent, reason: "requested_by_customer", metadata: { quote: row.q.number } });
  const d = await db();
  await d.update(quotes).set({ status: "refunded" }).where(eq(quotes.id, row.q.id));
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: "quote.refund", targetType: "quote", targetId: row.q.id, orgId: row.q.orgId, details: { refund: refund.id, reason: reason.slice(0, 200), entity: row.entity.key } });
  return { ok: true as const, refundId: refund.id };
}
