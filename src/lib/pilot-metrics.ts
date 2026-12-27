import "server-only";
import { and, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { playgroundContentIds } from "./lab-studio/link";
import { sendEmail } from "./team/email";
import { auditLog, classAssignments, classes, contentItems, events, organizations, pilotCheckins, programSchools, programs, quotes, skus, studentProgress, teachers } from "@/db/schema";

/** Smallest count a published report may show; smaller ones become "<10" so a small class can't be identified. */
export const SUPPRESS_BELOW = 10;
export const suppress = (n: number) => (n > 0 && n < SUPPRESS_BELOW ? "<10" : String(n));

export type SchoolRow = {
  orgId: string;
  school: string;
  kitsDelivered: number;
  teachersActive: number;
  classes: number;
  lessonsOn: number;
  lessonsDone: number;
  checkins: number;
  wouldBuy: { yes: number; maybe: number; no: number };
  quotes: number;
  pos: number;
  paid: number;
  refills: number;
  converted: boolean;
};

/** The pilot dashboard (brief §4.4): per school and overall. Counts only; nothing about individual students. */
export async function pilotMetrics(programKey: string) {
  const d = await db();
  const [p] = await d.select().from(programs).where(eq(programs.key, programKey));
  if (!p) return null;
  const schools = await d.select({ ps: programSchools, name: organizations.name }).from(programSchools).innerJoin(organizations, eq(programSchools.orgId, organizations.id)).where(eq(programSchools.programId, p.id));
  const orgIds = schools.map((s) => s.ps.orgId);
  const none = <T,>() => [] as T[];
  const since = new Date(Date.now() - 14 * 86400_000);
  const [tchs, cls, qs, cis, refillSkus] = orgIds.length
    ? await Promise.all([
        d.select({ id: teachers.id, orgId: teachers.orgId, last: teachers.lastSeenAt }).from(teachers).where(inArray(teachers.orgId, orgIds)),
        d.select({ id: classes.id, teacherId: classes.teacherId }).from(classes).innerJoin(teachers, eq(classes.teacherId, teachers.id)).where(inArray(teachers.orgId, orgIds)),
        d.select().from(quotes).where(inArray(quotes.orgId, orgIds)),
        d.select().from(pilotCheckins).where(eq(pilotCheckins.programId, p.id)),
        d.select({ id: skus.id }).from(skus).where(eq(skus.kind, "refill")),
      ])
    : [none<{ id: string; orgId: string | null; last: Date | null }>(), none<{ id: string; teacherId: string }>(), none<typeof quotes.$inferSelect>(), none<typeof pilotCheckins.$inferSelect>(), none<{ id: string }>()];
  const refillIds = new Set(refillSkus.map((r) => r.id));
  const classIds = cls.map((c) => c.id);
  const teacherOrg = new Map(tchs.map((t) => [t.id, t.orgId]));
  const classOrg = new Map(cls.map((c) => [c.id, teacherOrg.get(c.teacherId)]));
  const [lessonsOn, lessonsDone] = classIds.length
    ? await Promise.all([
        d.select({ class_id: classAssignments.classId, n: sql<number>`count(*)::int` }).from(classAssignments).where(inArray(classAssignments.classId, classIds)).groupBy(classAssignments.classId),
        d.select({ classId: studentProgress.classId, n: sql<number>`count(*)::int` }).from(studentProgress).where(and(inArray(studentProgress.classId, classIds), isNotNull(studentProgress.doneAt))).groupBy(studentProgress.classId),
      ])
    : [[], []];
  const onRows = lessonsOn;

  const rows: SchoolRow[] = schools.map(({ ps, name }) => {
    const oq = qs.filter((q) => q.orgId === ps.orgId);
    const kitQ = oq.filter((q) => !refillIds.has(q.skuId));
    const ci = cis.filter((c) => c.orgId === ps.orgId);
    return {
      orgId: ps.orgId,
      school: name,
      kitsDelivered: kitQ.filter((q) => q.deliveredAt).reduce((n, q) => n + q.quantity, 0),
      teachersActive: tchs.filter((t) => t.orgId === ps.orgId && t.last && t.last > since).length,
      classes: cls.filter((c) => teacherOrg.get(c.teacherId) === ps.orgId).length,
      lessonsOn: onRows.filter((r) => classOrg.get(r.class_id) === ps.orgId).reduce((n, r) => n + Number(r.n), 0),
      lessonsDone: lessonsDone.filter((r) => classOrg.get(r.classId) === ps.orgId).reduce((n, r) => n + Number(r.n), 0),
      checkins: ci.length,
      wouldBuy: { yes: ci.filter((c) => c.wouldBuy === "yes").length, maybe: ci.filter((c) => c.wouldBuy === "maybe").length, no: ci.filter((c) => c.wouldBuy === "no").length },
      quotes: kitQ.length,
      pos: kitQ.filter((q) => q.poNumber).length,
      paid: kitQ.filter((q) => q.paidAt).length,
      refills: oq.filter((q) => refillIds.has(q.skuId)).length,
      converted: kitQ.some((q) => q.quantity - q.freeUnits > 0 && (q.status === "approved" || q.paidAt)),
    };
  });
  const sum = (k: keyof Omit<SchoolRow, "orgId" | "school" | "wouldBuy" | "converted">) => rows.reduce((n, r) => n + (r[k] as number), 0);
  return {
    program: p,
    rows,
    total: {
      schools: rows.length,
      kitsDelivered: sum("kitsDelivered"),
      teachersActive: sum("teachersActive"),
      classes: sum("classes"),
      lessonsOn: sum("lessonsOn"),
      lessonsDone: sum("lessonsDone"),
      checkins: sum("checkins"),
      quotes: sum("quotes"),
      pos: sum("pos"),
      paid: sum("paid"),
      refills: sum("refills"),
      converted: rows.filter((r) => r.converted).length,
      labsCompleted: Number((await d.select({ n: sql<number>`count(*)::int` }).from(events).where(and(eq(events.name, "lab_completed"), orgIds.length ? inArray(events.orgId, orgIds) : sql`false`)))[0].n),
    },
  };
}

/** The pilot report CSV for CKF to publish: aggregate only, no names, counts under 10 suppressed. */
export function pilotReportCsv(m: NonNullable<Awaited<ReturnType<typeof pilotMetrics>>>) {
  const t = m.total;
  const lines = [
    "measure,value",
    `schools,${t.schools}`,
    `schools converted to paid orders,${t.converted}`,
    `kits delivered,${suppress(t.kitsDelivered)}`,
    `teachers active (14 days),${suppress(t.teachersActive)}`,
    `classes,${suppress(t.classes)}`,
    `lessons switched on,${suppress(t.lessonsOn)}`,
    `lessons completed,${suppress(t.lessonsDone)}`,
    `labs completed,${suppress(t.labsCompleted)}`,
    `check-ins,${suppress(t.checkins)}`,
    `quotes,${suppress(t.quotes)}`,
    `purchase orders,${suppress(t.pos)}`,
    `paid orders,${suppress(t.paid)}`,
    `refill orders,${suppress(t.refills)}`,
  ];
  return lines.join("\n") + "\n";
}

/** Whether a pilot teacher should see the check-in now: a class of theirs finished the lab since their last one. */
export async function checkinDue(teacherId: string) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) return null;
  const [ps] = await d.select().from(programSchools).where(eq(programSchools.orgId, t.orgId));
  if (!ps) return null;
  const [last] = await d.select({ at: sql<Date | null>`max(${pilotCheckins.createdAt})` }).from(pilotCheckins).where(eq(pilotCheckins.teacherId, teacherId));
  // Kit labs only: the check-in asks how a kit went, so a Playground lab doesn't start one.
  const extra = await playgroundContentIds();
  const lab = (await d.select({ id: contentItems.id }).from(contentItems).where(eq(contentItems.type, "lab"))).filter((l) => !extra.has(l.id));
  if (!lab.length) return null;
  const myClasses = (await d.select({ id: classes.id }).from(classes).where(eq(classes.teacherId, teacherId))).map((c) => c.id);
  if (!myClasses.length) return null;
  const after = last?.at ? new Date(last.at) : new Date(0);
  const [hit] = await d
    .select({ n: sql<number>`count(*)::int` })
    .from(studentProgress)
    .where(and(inArray(studentProgress.classId, myClasses), inArray(studentProgress.contentId, lab.map((l) => l.id)), gt(studentProgress.doneAt, after)));
  return hit.n > 0 ? { programId: ps.programId, orgId: t.orgId } : null;
}

export async function saveCheckin(teacherId: string, a: { ran: boolean; setupMinutes: number | null; broke: string; wouldBuy: "yes" | "maybe" | "no" }) {
  const d = await db();
  const [t] = await d.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t?.orgId) return null;
  const [ps] = await d.select().from(programSchools).where(eq(programSchools.orgId, t.orgId));
  const [row] = await d
    .insert(pilotCheckins)
    .values({ teacherId, orgId: t.orgId, programId: ps?.programId ?? null, ran: a.ran, setupMinutes: a.setupMinutes, broke: a.broke.trim().slice(0, 1000), wouldBuy: a.wouldBuy })
    .returning();
  return row;
}

/** Daily: email each pilot teacher whose check-in is due, once per due check-in. */
export async function emailDueCheckins() {
  const d = await db();
  const pilotOrgs = (await d.select({ orgId: programSchools.orgId }).from(programSchools)).map((r) => r.orgId);
  if (!pilotOrgs.length) return 0;
  const people = await d.select().from(teachers).where(inArray(teachers.orgId, pilotOrgs));
  let sent = 0;
  for (const t of people) {
    if (!(await checkinDue(t.id))) continue;
    const [last] = await d.select({ at: sql<Date | null>`max(${pilotCheckins.createdAt})` }).from(pilotCheckins).where(eq(pilotCheckins.teacherId, t.id));
    const [mailed] = await d
      .select({ n: sql<number>`count(*)::int` })
      .from(auditLog)
      .where(and(eq(auditLog.action, "pilot.checkin_emailed"), eq(auditLog.actorTeacherId, t.id), gt(auditLog.createdAt, last?.at ? new Date(last.at) : new Date(0))));
    if (mailed.n > 0) continue;
    const r = await sendEmail({ to: t.email, subject: "How did the Luminol lab go? (4 quick questions)", text: `Hi ${t.name.split(" ")[0]},\n\nYour class ran the Luminol lab. Four quick questions help us make the pilot better:\nhttps://materials.curiocrate.org/dashboard#checkin\n\nThank you.` });
    if (r.ok) {
      await d.insert(auditLog).values({ actorTeacherId: t.id, actorEmail: t.email, action: "pilot.checkin_emailed", targetType: "teacher", targetId: t.id, orgId: t.orgId, details: {} });
      sent++;
    }
  }
  return sent;
}
