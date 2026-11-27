import "server-only";
import { activeGrants } from "@/lib/access";
import { ownedClass } from "@/lib/classes";
import { resultsGrid, teachableKits, unitFor } from "@/lib/teach";

/**
 * How a class is doing, for Curie: counts only. No student names, nicknames, work or chats ever reach the model
 * ("18 of 28 finished A.3").
 */
export async function classProgressCounts(teacherId: string, classId: string) {
  const c = await ownedClass(classId, teacherId);
  if (!c) return null;
  const grants = await activeGrants({ kind: "teacher", teacherId, orgId: c.orgId });
  const { owned, all } = await teachableKits(grants);
  const kit = owned[0] ?? all[0];
  if (!kit) return { class: c.name, lessons: [] };
  const g = await resultsGrid(classId, await unitFor({ id: kit.id, slug: kit.slug, name: kit.name }, classId, grants));
  return {
    class: c.name,
    students: g.students.length,
    lessons: g.lessons.map((l, i) => ({ lesson: l.title, status_for_class: l.status, finished: g.counts[i].done, started: g.cells.filter((row) => row[i] === "started").length })),
  };
}
