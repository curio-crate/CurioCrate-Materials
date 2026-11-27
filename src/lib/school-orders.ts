import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, classLessonPlan, classes, contentItems, kits, programSchools, quotes, schoolCartLines, schoolOrders, skus, studentSessions, teachers } from "@/db/schema";
import { unitsFor } from "./pricing";
import { createQuote, offerFor } from "./store";
import { sendEmail } from "./team/email";

/*
 * School Orders (docs/TEACHER_AUDIT.md): one shared cart per school, what the school has ordered, and what it has.
 *
 * Stock is counted in runs: one run = one student doing the lab once. One Luminol kit serves one student and comes
 * with that student's first run; each refill is one more run (DECISIONS D11, D18). A class uses a run per student
 * when the teacher marks its run lesson (Luminol A.3, the six-well screen) taught.
 */

/** The lesson that uses up a run, per kit. */
export const RUN_LESSON: Record<string, string> = { luminol: "luminol-a3-find-your-limit" };

type Product = { id: string; key: string; kind: string; name: string; serves: string; servesSize: number | null; kitSlug: string };

async function productsFor(kitSlug: string) {
  const d = await db();
  const rows = await d.select({ s: skus, k: kits }).from(skus).innerJoin(kits, eq(skus.kitId, kits.id)).where(and(eq(kits.slug, kitSlug), eq(skus.active, true)));
  const pick = (kind: string): Product | null => {
    const r = rows.find((x) => x.s.kind === kind);
    return r ? { id: r.s.id, key: r.s.key, kind, name: r.s.name, serves: r.s.serves, servesSize: r.s.servesSize, kitSlug } : null;
  };
  return { kit: pick("kit"), refill: pick("refill") };
}

/** What the school has for one kit: boxes, refills, runs used and runs left. Delivered orders count; pilot kits count. */
export async function schoolStock(orgId: string, kitSlug: string) {
  const d = await db();
  const { kit, refill } = await productsFor(kitSlug);
  const [pilot] = await d.select({ free: programSchools.freeUnits }).from(programSchools).where(eq(programSchools.orgId, orgId));
  const delivered = await d.select({ skuId: quotes.skuId, qty: quotes.quantity, at: quotes.deliveredAt }).from(quotes).where(and(eq(quotes.orgId, orgId), isNotNull(quotes.deliveredAt)));
  const sum = (p: Product | null) => (p ? delivered.filter((q) => q.skuId === p.id).reduce((s, q) => s + q.qty, 0) : 0);
  const boxes = (kitSlug === "luminol" ? (pilot?.free ?? 0) : 0) + sum(kit);
  const refills = sum(refill);
  const lastDelivery = delivered.map((q) => q.at!).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  // Runs used: every class at the school whose run lesson is marked taught, one run per student in it.
  let used = 0;
  const runSlug = RUN_LESSON[kitSlug];
  if (runSlug) {
    const [lesson] = await d.select({ id: contentItems.id }).from(contentItems).where(eq(contentItems.slug, runSlug));
    if (lesson) {
      const taught = await d
        .select({ classId: classLessonPlan.classId })
        .from(classLessonPlan)
        .innerJoin(classes, eq(classes.id, classLessonPlan.classId))
        .where(and(eq(classLessonPlan.contentId, lesson.id), isNotNull(classLessonPlan.taughtAt), eq(classes.orgId, orgId)));
      for (const t of taught) used += await joined(t.classId);
    }
  }
  return { boxes, refills, runsUsed: used, runsLeft: Math.max(0, boxes + refills - used), lastDelivery, refillProduct: refill, kitProduct: kit };
}

async function joined(classId: string) {
  const d = await db();
  return (await d.select({ id: studentSessions.id }).from(studentSessions).where(eq(studentSessions.classId, classId))).length;
}

/**
 * What a lesson needs for the given classes (each with a student count), against what the school has. Every number
 * here is computed in code; Curie quotes these numbers and never makes its own.
 */
export async function computeMaterials(orgId: string, lessonSlug: string, classSizes: number[]) {
  const d = await db();
  const [lesson] = await d.select({ c: contentItems, kitSlug: kits.slug }).from(contentItems).innerJoin(kits, eq(contentItems.kitId, kits.id)).where(eq(contentItems.slug, lessonSlug));
  if (!lesson) return null;
  const kitSlug = lesson.kitSlug;
  const usesRun = RUN_LESSON[kitSlug] === lessonSlug;
  const perGroup = (lesson.c.body ?? []).filter((b) => b.type === "materials").flatMap((b) => ("items" in b ? b.items : []));
  const stock = await schoolStock(orgId, kitSlug);
  const refill = stock.refillProduct;
  const students = classSizes.reduce((s, n) => s + Math.max(0, Math.floor(n)), 0);
  const runsNeeded = usesRun && refill ? classSizes.reduce((s, n) => s + unitsFor(Math.max(0, Math.floor(n)), refill.serves, refill.servesSize), 0) : 0;
  // What's short: refills restock the kits a school has; a school with no kits yet needs kits (each brings its first run).
  const shortfall = Math.max(0, runsNeeded - stock.runsLeft);
  const needsKits = usesRun && stock.boxes === 0;
  const toOrder = needsKits ? 0 : shortfall;
  const kitsToOrder = needsKits ? shortfall : 0;
  const offer = refill && toOrder ? await offerFor(orgId, kitSlug, new Date(), "refill") : null;
  const kitOffer = stock.kitProduct && kitsToOrder ? await offerFor(orgId, kitSlug, new Date(), "kit") : null;
  return {
    lesson: { slug: lessonSlug, title: lesson.c.title, kitSlug },
    usesRun,
    classes: classSizes.length,
    students,
    runsNeeded,
    runsLeft: stock.runsLeft,
    refillsToOrder: toOrder,
    kitsToOrder,
    refill: refill && { key: refill.key, name: refill.name, unitCents: offer?.unitCents ?? null },
    kit: stock.kitProduct && { key: stock.kitProduct.key, name: stock.kitProduct.name, unitCents: kitOffer?.unitCents ?? null },
    /** The one thing to order, if anything: kits for a school with none, else refills. */
    order: kitsToOrder && stock.kitProduct ? { item: "kit" as const, key: stock.kitProduct.key, quantity: kitsToOrder, unitCents: kitOffer?.unitCents ?? null } : toOrder && refill ? { item: "refill" as const, key: refill.key, quantity: toOrder, unitCents: offer?.unitCents ?? null } : null,
    totalCents: offer ? offer.unitCents * toOrder : kitOffer ? kitOffer.unitCents * kitsToOrder : 0,
    perGroup,
  };
}

// ---------- The shared cart ----------

async function member(teacherId: string) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId || t.membership !== "active") return null;
  return t;
}

export type CartLine = Awaited<ReturnType<typeof cartLines>>[number];

export async function cartLines(orgId: string) {
  const d = await db();
  return d
    .select({ id: schoolCartLines.id, quantity: schoolCartLines.quantity, note: schoolCartLines.note, createdAt: schoolCartLines.createdAt, source: schoolCartLines.source, sku: { id: skus.id, key: skus.key, kind: skus.kind, name: skus.name }, kitSlug: kits.slug, by: { id: teachers.id, name: teachers.name } })
    .from(schoolCartLines)
    .innerJoin(skus, eq(skus.id, schoolCartLines.skuId))
    .innerJoin(kits, eq(kits.id, skus.kitId))
    .leftJoin(teachers, eq(teachers.id, schoolCartLines.addedByTeacherId))
    .where(and(eq(schoolCartLines.orgId, orgId), eq(schoolCartLines.status, "open")))
    .orderBy(schoolCartLines.createdAt);
}

export type AddResult =
  | { ok: true; lineId: string; quantity: number; merged: boolean }
  | { ok: false; error: string }
  | { ok: false; clash: { lineId: string; quantity: number; by: string | null } };

/**
 * Adds a product to the school cart. If someone already has that product in the cart, nothing changes until the
 * teacher says how to combine them: "add" (both amounts) or "larger" (keep the bigger one). Quantities never double
 * by accident.
 */
export async function addToCart(teacherId: string, input: { skuKey: string; quantity: number; note?: string | null; source?: string; merge?: "add" | "larger" }): Promise<AddResult> {
  const t = await member(teacherId);
  if (!t) return { ok: false, error: "Join your school first." };
  const qty = Math.floor(input.quantity);
  if (!(qty > 0 && qty <= 10000)) return { ok: false, error: "Pick a quantity from 1 to 10,000." };
  const d = await db();
  const [sku] = await d.select().from(skus).where(and(eq(skus.key, input.skuKey), eq(skus.active, true)));
  if (!sku || (sku.kind !== "kit" && sku.kind !== "refill")) return { ok: false, error: "That can't go in the school cart." };
  const [existing] = await d.select().from(schoolCartLines).where(and(eq(schoolCartLines.orgId, t.orgId!), eq(schoolCartLines.skuId, sku.id), eq(schoolCartLines.status, "open")));
  const note = input.note?.trim().slice(0, 200) || null;
  if (existing && !input.merge) {
    const [by] = existing.addedByTeacherId ? await d.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, existing.addedByTeacherId)) : [];
    return { ok: false, clash: { lineId: existing.id, quantity: existing.quantity, by: by?.name ?? null } };
  }
  if (existing) {
    const quantity = input.merge === "add" ? existing.quantity + qty : Math.max(existing.quantity, qty);
    const notes = [existing.note, note].filter(Boolean).join(" · ").slice(0, 400) || null;
    await d.update(schoolCartLines).set({ quantity, note: notes, updatedAt: new Date() }).where(eq(schoolCartLines.id, existing.id));
    await audit(t, "cart.merge", existing.id, { sku: sku.key, added: qty, mode: input.merge, quantity });
    return { ok: true, lineId: existing.id, quantity, merged: true };
  }
  const [line] = await d.insert(schoolCartLines).values({ orgId: t.orgId!, skuId: sku.id, quantity: qty, note, addedByTeacherId: t.id, source: input.source ?? "orders" }).returning();
  await audit(t, "cart.add", line.id, { sku: sku.key, quantity: qty, source: line.source });
  return { ok: true, lineId: line.id, quantity: qty, merged: false };
}

/** Changes a line's quantity (0 removes it). Anyone at the school can; every change is logged with who made it. */
export async function updateCartLine(teacherId: string, lineId: string, quantity: number) {
  const t = await member(teacherId);
  if (!t) return false;
  const d = await db();
  const [line] = await d.select().from(schoolCartLines).where(and(eq(schoolCartLines.id, lineId), eq(schoolCartLines.orgId, t.orgId!), eq(schoolCartLines.status, "open")));
  if (!line) return false;
  const q = Math.floor(quantity);
  if (q <= 0) {
    await d.update(schoolCartLines).set({ status: "removed", updatedAt: new Date() }).where(eq(schoolCartLines.id, lineId));
    await audit(t, "cart.remove", lineId, { quantity: line.quantity });
  } else {
    await d.update(schoolCartLines).set({ quantity: Math.min(10000, q), updatedAt: new Date() }).where(eq(schoolCartLines.id, lineId));
    await audit(t, "cart.update", lineId, { from: line.quantity, to: q });
  }
  return true;
}

/** A teacher who can't submit asks the school's admins to look at the cart (email + logged). */
export async function askForApproval(teacherId: string, appUrl: string) {
  const t = await member(teacherId);
  if (!t) return { ok: false as const, error: "Join your school first." };
  const d = await db();
  const admins = await d.select().from(teachers).where(and(eq(teachers.orgId, t.orgId!), eq(teachers.isOrgAdmin, true), eq(teachers.membership, "active")));
  const lines = await cartLines(t.orgId!);
  if (!lines.length) return { ok: false as const, error: "The school cart is empty." };
  if (!admins.length) return { ok: false as const, error: "Your school has no admin yet. Ask us to set one up: contact@curiocrate.org." };
  const list = lines.map((l) => `- ${l.quantity} × ${l.sku.name}${l.note ? ` (${l.note})` : ""}`).join("\n");
  for (const a of admins) await sendEmail({ to: a.email, subject: `${t.name} asks you to approve the school order`, text: `${t.name} asked you to look at your school's cart:\n\n${list}\n\nReview and submit it: ${appUrl}/orders` });
  await audit(t, "cart.ask_approval", t.orgId!, { admins: admins.length, lines: lines.length });
  return { ok: true as const, admins: admins.length };
}

/**
 * An admin submits the whole cart as one school order: one quote per product, from the current seller and price
 * book (store.createQuote), then the usual quote → PO → invoice or card flow.
 */
export async function submitCart(teacherId: string, payment: "po" | "card") {
  const t = await member(teacherId);
  if (!t) return { ok: false as const, error: "Join your school first." };
  if (!t.isOrgAdmin) return { ok: false as const, error: "Only a school admin can submit the order. Ask for approval instead." };
  const d = await db();
  const lines = await cartLines(t.orgId!);
  if (!lines.length) return { ok: false as const, error: "The school cart is empty." };
  const bySku = new Map<string, { kitSlug: string; kind: "kit" | "refill"; qty: number; lineIds: string[] }>();
  for (const l of lines) {
    const g = bySku.get(l.sku.id) ?? { kitSlug: l.kitSlug, kind: l.sku.kind as "kit" | "refill", qty: 0, lineIds: [] };
    g.qty += l.quantity;
    g.lineIds.push(l.id);
    bySku.set(l.sku.id, g);
  }
  const made: { id: string; number: string }[] = [];
  for (const g of bySku.values()) {
    const q = await createQuote(t.id, g.kitSlug, g.qty, payment, g.kind);
    made.push({ id: q.id, number: q.number });
  }
  const [order] = await d.insert(schoolOrders).values({ orgId: t.orgId!, submittedByTeacherId: t.id, payment, quoteIds: made.map((m) => m.id) }).returning();
  await d.update(schoolCartLines).set({ status: "submitted", schoolOrderId: order.id, updatedAt: new Date() }).where(inArray(schoolCartLines.id, lines.map((l) => l.id)));
  await audit(t, "cart.submit", order.id, { quotes: made.map((m) => m.number), payment });
  return { ok: true as const, orderId: order.id, quotes: made };
}

export type OrderStatus = "Requested" | "Approved" | "Shipped" | "Arrived" | "Cancelled" | "Refunded";
export const orderStatus = (q: Pick<typeof quotes.$inferSelect, "status" | "approvedAt" | "shippedAt" | "deliveredAt">): OrderStatus =>
  q.status === "cancelled" ? "Cancelled" : q.status === "refunded" ? "Refunded" : q.deliveredAt ? "Arrived" : q.shippedAt ? "Shipped" : q.approvedAt || q.status === "approved" ? "Approved" : "Requested";

/** Every order the school has placed, newest first, with who asked and for which classes (from the cart notes). */
export async function schoolOrderHistory(orgId: string) {
  const d = await db();
  const rows = await d
    .select({ q: quotes, sku: { name: skus.name, kind: skus.kind }, by: teachers.name })
    .from(quotes)
    .innerJoin(skus, eq(skus.id, quotes.skuId))
    .leftJoin(teachers, eq(teachers.id, quotes.teacherId))
    .where(eq(quotes.orgId, orgId))
    .orderBy(desc(quotes.createdAt));
  const orders = await d.select().from(schoolOrders).where(eq(schoolOrders.orgId, orgId));
  const lines = orders.length ? await d.select({ orderId: schoolCartLines.schoolOrderId, note: schoolCartLines.note, skuId: schoolCartLines.skuId, by: teachers.name }).from(schoolCartLines).leftJoin(teachers, eq(teachers.id, schoolCartLines.addedByTeacherId)).where(inArray(schoolCartLines.schoolOrderId, orders.map((o) => o.id))) : [];
  return rows.map((r) => {
    const order = orders.find((o) => o.quoteIds.includes(r.q.id));
    const mine = order ? lines.filter((l) => l.orderId === order.id && l.skuId === r.q.skuId) : [];
    return {
      id: r.q.id,
      number: r.q.number,
      item: r.sku.name,
      kind: r.sku.kind,
      quantity: r.q.quantity,
      totalCents: r.q.totalCents,
      unitCents: r.q.unitCents,
      payment: r.q.payment,
      status: orderStatus(r.q),
      requestedBy: r.by,
      forWho: mine.map((l) => [l.by, l.note].filter(Boolean).join(": ")).filter(Boolean),
      createdAt: r.q.createdAt,
      shippedAt: r.q.shippedAt,
      deliveredAt: r.q.deliveredAt,
      carrier: r.q.carrier,
      tracking: r.q.tracking,
      invoiceUrl: r.q.invoiceUrl,
    };
  });
}

/** Teachers who put lines into the school order this quote belongs to: they hear when it ships and arrives. */
export async function orderParticipants(quoteId: string) {
  const d = await db();
  const [q] = await d.select({ orgId: quotes.orgId }).from(quotes).where(eq(quotes.id, quoteId));
  if (!q?.orgId) return [];
  const order = (await d.select().from(schoolOrders).where(eq(schoolOrders.orgId, q.orgId))).find((o) => o.quoteIds.includes(quoteId));
  if (!order) return [];
  const rows = await d.select({ email: teachers.email }).from(schoolCartLines).innerJoin(teachers, eq(teachers.id, schoolCartLines.addedByTeacherId)).where(eq(schoolCartLines.schoolOrderId, order.id));
  return [...new Set(rows.map((r) => r.email))];
}

async function audit(t: { id: string; email: string; orgId: string | null }, action: string, targetId: string, details: Record<string, unknown>) {
  const d = await db();
  await d.insert(auditLog).values({ actorTeacherId: t.id, actorEmail: t.email, action, targetType: "school_cart", targetId, orgId: t.orgId, details });
}
