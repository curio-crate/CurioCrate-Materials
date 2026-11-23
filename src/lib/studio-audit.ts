import "server-only";
import { db } from "@/db";
import { auditLog } from "@/db/schema";

/** A Studio account doing something (what requireAdmin returns). */
export type StudioActor = { adminId: string; role: import("./auth/roles").StudioRole; email: string };

/** One audit row for a Studio action, with the account id so the audit log can filter by person. */
export async function studioAudit(actor: StudioActor, action: string, targetType: string, targetId: string | null, details: Record<string, unknown> = {}) {
  const d = await db();
  await d.insert(auditLog).values({ actorEmail: actor.email, actorAdminId: actor.adminId, action, targetType, targetId, details });
}
