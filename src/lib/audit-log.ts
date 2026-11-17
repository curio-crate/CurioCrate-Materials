import "server-only";
import { and, count, desc, eq, gte, ilike, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, auditLog, organizations } from "@/db/schema";

// The audit log (Phase 5): filter by person, action, record type and dates, page through it, export it as CSV.
// Rows written by Studio actions carry the account id; older rows are matched to an account by username.
// Retention: rows are kept for as long as the account exists; nothing in the app deletes them.

export type AuditFilter = { actor?: string; action?: string; target?: string; from?: string; to?: string; page?: number };
export const AUDIT_PAGE = 50;

function where(f: AuditFilter): SQL | undefined {
  const c: (SQL | undefined)[] = [];
  if (f.actor && /^[0-9a-f-]{36}$/i.test(f.actor)) c.push(or(eq(auditLog.actorAdminId, f.actor), and(isNull(auditLog.actorAdminId), sql`${auditLog.actorEmail} = (select username from admin_users where id = ${f.actor})`)));
  else if (f.actor) c.push(ilike(auditLog.actorEmail, `%${f.actor}%`));
  if (f.action) c.push(ilike(auditLog.action, `${f.action.replace(/[%_\\]/g, "")}%`));
  if (f.target) c.push(eq(auditLog.targetType, f.target));
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) c.push(gte(auditLog.createdAt, new Date(`${f.from}T00:00:00Z`)));
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) c.push(lt(auditLog.createdAt, new Date(new Date(`${f.to}T00:00:00Z`).getTime() + 86400_000)));
  return c.length ? and(...c) : undefined;
}

export async function queryAudit(f: AuditFilter, limit = AUDIT_PAGE) {
  const d = await db();
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const w = where(f);
  const [rows, [{ n }]] = await Promise.all([
    d
      .select({ a: auditLog, orgName: organizations.name, adminName: adminUsers.name })
      .from(auditLog)
      .leftJoin(organizations, eq(organizations.id, auditLog.orgId))
      .leftJoin(adminUsers, or(eq(adminUsers.id, auditLog.actorAdminId), and(isNull(auditLog.actorAdminId), eq(adminUsers.username, auditLog.actorEmail))))
      .where(w)
      .orderBy(desc(auditLog.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    d.select({ n: count() }).from(auditLog).where(w),
  ]);
  return { rows, total: n, page, pages: Math.max(1, Math.ceil(n / limit)) };
}

/** Filter choices: Studio people, record types and action groups seen in the log. */
export async function auditFacets() {
  const d = await db();
  const [people, targets, actions] = await Promise.all([
    d.select({ id: adminUsers.id, name: adminUsers.name, username: adminUsers.username }).from(adminUsers).orderBy(adminUsers.name),
    d.selectDistinct({ t: auditLog.targetType }).from(auditLog),
    d.selectDistinct({ a: sql<string>`split_part(${auditLog.action}, '.', 1)` }).from(auditLog),
  ]);
  return { people, targets: targets.map((t) => t.t).sort(), actions: actions.map((a) => a.a).filter(Boolean).sort() };
}
