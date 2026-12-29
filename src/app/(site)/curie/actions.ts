"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { curieTeacherOutputs, curieTeacherThreads, teacherContext } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string, max: number) => {
  const x = Math.floor(Number(s(f, k)));
  return x > 0 && x <= max ? x : null;
};

/** My teaching: what the teacher tells Curie. Private to them; they can change or delete it any time. */
export async function saveContextAction(form: FormData) {
  const v = await requireSchool("/curie/teaching");
  const d = await db();
  const values = {
    grade: s(form, "grade").slice(0, 40) || null,
    periodMinutes: n(form, "periodMinutes", 300),
    classCount: n(form, "classCount", 20),
    classSize: n(form, "classSize", 60),
    curriculumName: s(form, "curriculumName").slice(0, 120) || null,
    curriculum: s(form, "curriculum").slice(0, 50000) || null,
    notes: s(form, "notes").slice(0, 4000) || null,
    updatedAt: new Date(),
  };
  await d.insert(teacherContext).values({ teacherId: v.teacher.id, ...values }).onConflictDoUpdate({ target: teacherContext.teacherId, set: values });
  redirect("/curie/teaching?ok=1");
}

export async function deleteContextAction() {
  const v = await requireSchool("/curie/teaching");
  const d = await db();
  await d.delete(teacherContext).where(eq(teacherContext.teacherId, v.teacher.id));
  redirect("/curie/teaching?deleted=1");
}

/** Keep a conversation past the 30 days (or let it go again). */
export async function keepThreadAction(form: FormData) {
  const v = await requireSchool("/curie");
  const d = await db();
  await d.update(curieTeacherThreads).set({ saved: s(form, "keep") === "1" }).where(and(eq(curieTeacherThreads.id, s(form, "thread")), eq(curieTeacherThreads.teacherId, v.teacher.id)));
  revalidatePath("/curie");
}

export async function deleteThreadAction(form: FormData) {
  const v = await requireSchool("/curie");
  const d = await db();
  await d.delete(curieTeacherThreads).where(and(eq(curieTeacherThreads.id, s(form, "thread")), eq(curieTeacherThreads.teacherId, v.teacher.id)));
  redirect("/curie");
}

export async function deleteOutputAction(form: FormData) {
  const v = await requireSchool("/curie");
  const d = await db();
  await d.delete(curieTeacherOutputs).where(and(eq(curieTeacherOutputs.id, s(form, "id")), eq(curieTeacherOutputs.teacherId, v.teacher.id)));
  redirect("/curie");
}
