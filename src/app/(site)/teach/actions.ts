"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { ClassLimitError, createClass } from "@/lib/classes";
import { markTaught, shareLesson, showAnswers } from "@/lib/teach";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function newClassAction(form: FormData) {
  const v = await requireSchool("/teach");
  const name = s(form, "name").slice(0, 60) || "My class";
  let id: string;
  try {
    id = (await createClass(v.teacher.id, v.org.id, name)).id;
  } catch (e) {
    if (e instanceof ClassLimitError) redirect(`/teach?err=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/teach?class=${id}`);
}

export async function shareAction(form: FormData) {
  const v = await requireSchool("/teach");
  await shareLesson(v.teacher.id, s(form, "class"), s(form, "lesson"), s(form, "on") === "1");
  revalidatePath("/teach");
  revalidatePath("/lessons/[slug]", "page");
}

export async function taughtAction(form: FormData) {
  const v = await requireSchool("/teach");
  await markTaught(v.teacher.id, s(form, "class"), s(form, "lesson"), s(form, "on") === "1");
  revalidatePath("/teach");
  revalidatePath("/lessons/[slug]", "page");
}

export async function answersAction(form: FormData) {
  const v = await requireSchool("/teach");
  await showAnswers(v.teacher.id, s(form, "class"), s(form, "key"), s(form, "on") === "1");
  revalidatePath("/teach");
  revalidatePath("/lessons/[slug]", "page");
}
