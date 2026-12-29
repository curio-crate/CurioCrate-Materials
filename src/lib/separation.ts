import "server-only";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { agreements, auditLog, entities, entitlements, organizations, quotes, teachers } from "@/db/schema";

/**
 * Separation day (brief §3.3), run by staff in Studio on Feb 26, 2027, never automatically.
 * The real run only switches the default seller for NEW sales and new subscriptions. Everything CKF sold stays CKF's
 * (quotes, invoices, refunds, its Stripe webhook). Renewals and student data move only after a school accepts.
 */
export async function separationReport() {
  const d = await db();
  const all = await d.select().from(entities);
  const ckf = all.find((e) => e.key === "ckf");
  const company = all.find((e) => e.key === "company");
  const [ckfQuotes] = ckf ? await d.select({ n: count() }).from(quotes).where(eq(quotes.entityId, ckf.id)) : [{ n: 0 }];
  const subs = await d.select({ orgId: entitlements.orgId }).from(entitlements).where(and(eq(entitlements.kind, "subscription"), sql`${entitlements.revokedAt} is null`, sql`(${entitlements.endsAt} is null or ${entitlements.endsAt} > now())`));
  const schools = await d.select({ id: organizations.id }).from(organizations).where(eq(organizations.type, "school"));
  const accepted = company ? await d.select({ orgId: agreements.orgId }).from(agreements).where(and(eq(agreements.entityId, company.id), eq(agreements.kind, "terms"), eq(agreements.decision, "accepted"))) : [];
  const problems = [
    !company && "There is no company seller record.",
    company && company.legalName.includes("[CONFIRM") && "The company's legal name is still a placeholder.",
    company && !company.stripeKeyEnv && "The company has no Stripe key configured.",
  ].filter(Boolean) as string[];
  return {
    defaultNow: all.find((e) => e.isDefault)?.legalName ?? "none",
    defaultAfter: company?.legalName ?? "none",
    unchanged: { ckfQuotes: ckfQuotes.n, note: "Stay with Connect Key Foundation, with its invoices, refunds and Stripe webhook." },
    subscriptionsActive: subs.length,
    schoolsToNotify: schools.length,
    schoolsAccepted: new Set(accepted.map((a) => a.orgId)).size,
    problems,
  };
}

export async function runSeparation(admin: { adminId: string | null; email: string }, dryRun: boolean) {
  const report = await separationReport();
  const d = await db();
  await d.insert(auditLog).values({ actorAdminId: admin.adminId, actorEmail: admin.email, action: dryRun ? "separation.dry_run" : "separation.run", targetType: "entities", targetId: "default", details: report });
  if (dryRun || report.problems.length) return { ran: false, report };
  await d.transaction(async (tx) => {
    await tx.update(entities).set({ isDefault: false }).where(eq(entities.key, "ckf"));
    await tx.update(entities).set({ isDefault: true, active: true }).where(eq(entities.key, "company"));
  });
  return { ran: true, report };
}

/** For a school admin's home: does the operator change need this school's answer? */
export async function operatorNoticeFor(orgId: string) {
  const d = await db();
  const [def] = await d.select().from(entities).where(and(eq(entities.isDefault, true), eq(entities.active, true)));
  if (!def || def.key === "ckf") return null;
  const [answered] = await d.select().from(agreements).where(and(eq(agreements.orgId, orgId), eq(agreements.entityId, def.id), eq(agreements.kind, "terms"))).orderBy(desc(agreements.createdAt)).limit(1);
  return answered ? null : def;
}

/** A school admin accepts or declines the new operator's terms. Records the version and who decided. */
export async function answerOperatorChange(teacherId: string, accept: boolean) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId || !t.isOrgAdmin) return null;
  const def = await operatorNoticeFor(t.orgId);
  if (!def) return null;
  const [row] = await d.insert(agreements).values({ orgId: t.orgId, entityId: def.id, kind: "terms", version: def.termsVersion, decision: accept ? "accepted" : "declined", signerName: t.name, signedByTeacherId: t.id }).returning();
  await d.insert(auditLog).values({ actorTeacherId: t.id, actorEmail: t.email, action: accept ? "operator.accepted" : "operator.declined", targetType: "entity", targetId: def.id, orgId: t.orgId, details: { version: def.termsVersion } });
  return row;
}

/** Student Curie.AI for a pilot school stays off until that school has a signed data privacy agreement (brief §7). */
export async function studentCurieAllowed(orgId: string | null) {
  if (!orgId) return true;
  const d = await db();
  const { programSchools } = await import("@/db/schema");
  const [inPilot] = await d.select({ n: count() }).from(programSchools).where(eq(programSchools.orgId, orgId));
  if (!inPilot.n) return true;
  const [dpa] = await d.select({ n: count() }).from(agreements).where(and(inArray(agreements.orgId, [orgId]), eq(agreements.kind, "dpa"), eq(agreements.decision, "accepted")));
  return dpa.n > 0;
}
