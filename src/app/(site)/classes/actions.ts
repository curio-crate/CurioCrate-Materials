"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { features } from "@/lib/features";
import { ClassLimitError, createClass, deleteClass, newClassCode, ownedClass, removeStudent, setAssigned, updateClass } from "@/lib/classes";
import { track } from "@/lib/events";
import { studentCurieAllowed } from "@/lib/separation";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Back to the class page, on the tab the form was on, with the result of the action. */
const back = (id: string, msg: string, kind: "ok" | "err" = "ok", tab = "") => redirect(`/classes/${id}?${tab ? `tab=${tab}&` : ""}${kind}=${encodeURIComponent(msg)}`);

export async function createClassAction(form: FormData) {
  const v = await requireSchool("/classes");
  const name = s(form, "name");
  if (name.length < 2) redirect("/classes?err=Name%20your%20class.");
  let id: string;
  try {
    id = (await createClass(v.teacher.id, v.org.id, name)).id;
    await track("class_created", { teacherId: v.teacher.id, orgId: v.org.id });
  } catch (e) {
    if (e instanceof ClassLimitError) redirect(`/classes?err=${encodeURIComponent(e.message)}`);
    throw e;
  }
  // Lessons first, then the code: a student who joins before anything is switched on finds an empty page.
  redirect(`/classes/${id}?ok=${encodeURIComponent("Class created. Next: switch on what your students should see, then share the code.")}`);
}

async function mine(form: FormData) {
  const v = await requireSchool("/classes");
  const c = await ownedClass(s(form, "classId"), v.teacher.id);
  if (!c) redirect("/classes");
  return c;
}

export async function assignAction(form: FormData) {
  const c = await mine(form);
  await setAssigned(c.id, s(form, "contentId"), s(form, "on") === "1");
  if (s(form, "on") === "1") await track("lesson_enabled", { teacherId: c.teacherId, orgId: null }, { contentId: s(form, "contentId") });
  revalidatePath(`/classes/${c.id}`);
}

export async function curieAction(form: FormData) {
  const c = await mine(form);
  const limit = Math.max(10, Math.min(2000, Number(s(form, "limit")) || c.curieDailyLimit));
  if (s(form, "enabled") === "1" && !(await studentCurieAllowed(c.orgId))) back(c.id, "Curie.AI for students needs your school's data privacy agreement first. Ask us for it.", "err", "settings");
  await updateClass(c.id, { curieEnabled: s(form, "enabled") === "1", curieDailyLimit: limit });
  back(c.id, s(form, "enabled") === "1" ? "Curie.AI is on for this class." : "Curie.AI is off for this class.", "ok", "settings");
}

export async function removeStudentAction(form: FormData) {
  const c = await mine(form);
  await removeStudent(c.id, s(form, "studentId"));
  back(c.id, "Student removed. Their seat is free again.", "ok", "students");
}

export async function newCodeAction(form: FormData) {
  const c = await mine(form);
  const updated = await newClassCode(c.id);
  back(c.id, `New class code: ${updated.classCode}. Students already in the class stay in it.`, "ok", "settings");
}

export async function renameClassAction(form: FormData) {
  const c = await mine(form);
  const name = s(form, "name");
  if (name.length < 2) back(c.id, "Name your class.", "err", "settings");
  await updateClass(c.id, { name: name.slice(0, 60) });
  back(c.id, "Class renamed.", "ok", "settings");
}

export async function deleteClassAction(form: FormData) {
  const c = await mine(form);
  if (form.get("confirm") !== "on") back(c.id, "Tick the box to confirm.", "err", "settings");
  await deleteClass(c.id);
  redirect(`/classes?ok=${encodeURIComponent(`${c.name} was deleted.`)}`);
}

/** Pause or reopen joining. Students already in the class are not affected. */
export async function pauseJoinAction(form: FormData) {
  const c = await mine(form);
  const paused = s(form, "paused") === "1";
  await updateClass(c.id, { joinPaused: paused });
  back(c.id, paused ? "Joining is paused. Students already in the class can keep working." : "Joining is open again.", "ok", "settings");
}

/** Whether this class asks students for a first name and last initial, or only ever shows generated nicknames. */
export async function namesModeAction(form: FormData) {
  const c = await mine(form);
  if (!features.studentNames) back(c.id, "Student names aren't available yet.", "err", "settings");
  const nicknamesOnly = s(form, "nicknamesOnly") === "1";
  await updateClass(c.id, { nicknamesOnly });
  back(c.id, nicknamesOnly ? "This class now uses nicknames only." : "New students will be asked for a first name and last initial.", "ok", "settings");
}
