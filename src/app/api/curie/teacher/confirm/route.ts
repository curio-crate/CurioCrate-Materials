import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { auditLog, curieTeacherMessages } from "@/db/schema";
import { getViewer } from "@/lib/auth/viewer";
import { runCard, type Card } from "@/lib/curie-teacher/tools";
import { json, sameOrigin } from "@/lib/http";

/** The teacher clicked Confirm on one of Curie's action cards: run it (re-checked), once, and record the result. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const v = await getViewer();
  if (!v?.org) return json({ error: "Sign in as a teacher first." }, 401);
  const { messageId, cardId } = (await req.json().catch(() => ({}))) as { messageId?: string; cardId?: string };
  const d = await db();
  const [m] = messageId ? await d.select().from(curieTeacherMessages).where(and(eq(curieTeacherMessages.id, messageId), eq(curieTeacherMessages.teacherId, v.teacher.id))) : [];
  const data = (m?.data ?? {}) as { cards?: Card[] };
  const card = data.cards?.find((c) => c.id === cardId);
  if (!m || !card) return json({ error: "That action isn't available any more." }, 404);
  if (card.status !== "pending") return json({ status: card.status, result: card.result ?? "Already done." });
  const me = { teacherId: v.teacher.id, orgId: v.org.id, name: v.teacher.name, isAdmin: v.teacher.isOrgAdmin, currentClassId: null };
  const r = await runCard(me, card);
  card.status = r.ok ? "done" : "failed";
  card.result = r.result;
  await d.update(curieTeacherMessages).set({ data: { ...data, cards: data.cards } }).where(eq(curieTeacherMessages.id, m.id));
  await d.insert(auditLog).values({ actorTeacherId: v.teacher.id, actorEmail: v.teacher.email, action: `curie.confirm.${card.kind}`, targetType: "curie_card", targetId: card.id, orgId: v.org.id, details: { label: card.label, ok: r.ok } });
  return json({ status: card.status, result: r.result });
}
