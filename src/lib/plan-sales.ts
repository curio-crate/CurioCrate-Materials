import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, entities, entitlements, priceBookPrices, priceBooks, programSchools, programs, quotes, skus, teachers } from "@/db/schema";
import { track } from "./events";
import type { PlanId } from "./plans";
import { QUOTE_VALID_DAYS } from "./store";
import { brand } from "@/config/brand";

export const TRIAL_DAYS = 30;

/** A 30-day Teacher plan trial, no card. Once per teacher. */
export async function startTrial(teacherId: string) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) return null; // access rows belong to a school, so the trial starts once the teacher has one
  const ends = new Date(Date.now() + TRIAL_DAYS * 86400_000);
  const [row] = await d.insert(entitlements).values({ teacherId, orgId: t.orgId, kind: "subscription", plan: "teacher", source: "trial", sourceRef: `trial:${teacherId}`, endsAt: ends }).onConflictDoNothing().returning();
  if (row) await track("trial_started", { teacherId, orgId: t.orgId });
  return row ?? null;
}

export async function trialFor(teacherId: string) {
  const d = await db();
  const [row] = await d.select().from(entitlements).where(eq(entitlements.sourceRef, `trial:${teacherId}`));
  return row ?? null;
}

/** School and District plans (and Teacher, by PO) as a quote. Pilot schools get Founding School prices after the pilot. */
export async function createPlanQuote(teacherId: string, plan: PlanId, payment: "po" | "card", now = new Date()) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) throw new Error("Choose your school first.");
  const [sku] = await d.select().from(skus).where(eq(skus.key, `SUB-${plan.toUpperCase()}`));
  const [pilot] = await d.select({ p: programs }).from(programSchools).innerJoin(programs, eq(programSchools.programId, programs.id)).where(eq(programSchools.orgId, t.orgId));
  const bookKey = pilot && now > pilot.p.endsAt ? "founding" : "list";
  const [price] = await d.select({ unitCents: priceBookPrices.unitCents }).from(priceBookPrices).innerJoin(priceBooks, eq(priceBookPrices.priceBookId, priceBooks.id)).where(and(eq(priceBookPrices.skuId, sku.id), eq(priceBooks.key, bookKey)));
  const [entity] = await d.select().from(entities).where(and(eq(entities.isDefault, true), eq(entities.active, true)));
  const year = now.getUTCFullYear();
  const [{ n }] = await d.select({ n: sql<number>`count(*)::int` }).from(quotes).where(sql`${quotes.number} like ${`Q-${year}-%`}`);
  const [q] = await d
    .insert(quotes)
    .values({ number: `Q-${year}-${String(n + 1).padStart(4, "0")}`, entityId: entity.id, orgId: t.orgId, teacherId, skuId: sku.id, quantity: 1, unitCents: price.unitCents, subtotalCents: price.unitCents, totalCents: price.unitCents, payment, validUntil: new Date(now.getTime() + QUOTE_VALID_DAYS * 86400_000) })
    .returning();
  await d.insert(auditLog).values({ actorTeacherId: teacherId, actorEmail: t.email, action: "quote.create", targetType: "quote", targetId: q.id, orgId: t.orgId, details: { plan, priceBook: bookKey } });
  await track("quote_created", { teacherId, orgId: t.orgId }, { plan, totalCents: q.totalCents });
  return q;
}

/** When a plan quote is approved or paid: one year of the plan, for the teacher (Teacher) or the whole school. */
export async function grantPlanFromQuote(q: typeof quotes.$inferSelect, skuKey: string) {
  const plan = skuKey.replace("SUB-", "").toLowerCase();
  if (!q.orgId) return;
  const d = await db();
  const ends = new Date(Date.now() + 365 * 86400_000);
  await d
    .insert(entitlements)
    .values({ orgId: q.orgId, teacherId: plan === "teacher" ? q.teacherId : null, kind: "subscription", plan, source: "quote", sourceRef: `quote:${q.id}`, endsAt: ends })
    .onConflictDoNothing();
  await track("subscription_started", { teacherId: q.teacherId, orgId: q.orgId }, { plan, quote: q.number });
}

/** Daily: remind trial teachers 7 days and 1 day before the trial ends (each reminder once). */
export async function remindTrials(now = new Date()) {
  const d = await db();
  const rows = await d.select({ e: entitlements, t: teachers }).from(entitlements).innerJoin(teachers, eq(entitlements.teacherId, teachers.id)).where(and(eq(entitlements.source, "trial"), sql`${entitlements.endsAt} > ${now.toISOString()}::timestamptz`));
  const { sendEmail } = await import("./team/email");
  let sent = 0;
  for (const { e, t } of rows) {
    const days = Math.ceil(((e.endsAt?.getTime() ?? 0) - now.getTime()) / 86400_000);
    const mark = days <= 1 ? "1" : days <= 7 ? "7" : null;
    if (!mark) continue;
    const action = `trial.reminded_${mark}`;
    const [done] = await d.select({ n: sql<number>`count(*)::int` }).from(auditLog).where(and(eq(auditLog.action, action), eq(auditLog.actorTeacherId, t.id)));
    if (done.n) continue;
    const r = await sendEmail({ to: t.email, subject: days <= 1 ? `Your ${brand.shortName} trial ends tomorrow` : `One week left in your ${brand.shortName} trial`, text: `Hi ${t.name.split(" ")[0]},\n\nYour Teacher plan trial ends ${e.endsAt?.toDateString()}. Kit lessons stay free forever. To keep everything else: https://materials.curiocrate.org/plans?plan=teacher` });
    if (r.ok) {
      await d.insert(auditLog).values({ actorTeacherId: t.id, actorEmail: t.email, action, targetType: "teacher", targetId: t.id, orgId: t.orgId, details: {} });
      sent++;
    }
  }
  return sent;
}

/** Why a teacher can use what they use, for the home page: each source and until when. */
export async function accessReasons(teacherId: string, orgId: string) {
  const d = await db();
  const rows = await d
    .select()
    .from(entitlements)
    .where(and(sql`(${entitlements.teacherId} = ${teacherId} or (${entitlements.orgId} = ${orgId} and ${entitlements.teacherId} is null))`, sql`${entitlements.revokedAt} is null`, sql`(${entitlements.endsAt} is null or ${entitlements.endsAt} > now())`));
  return rows.map((r) => ({
    what: r.kind === "kit" ? "Kit" : `${(r.plan ?? "").replace(/^./, (c) => c.toUpperCase())} plan`,
    why: r.source === "program" ? "Pilot" : r.source === "trial" ? "Free trial" : r.source === "redemption" ? "Kit code" : r.source === "quote" ? "School order" : r.source === "stripe" ? "Subscription" : "Your school",
    until: r.endsAt,
    kitId: r.kitId,
  }));
}
