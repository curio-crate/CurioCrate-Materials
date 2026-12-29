"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentStudent, isAssigned, markProgress, unmarkDone } from "@/lib/classes";
import { getContentById } from "@/lib/content";

/** A class student finishes (or un-finishes) a lesson that's switched on for their class. Nothing else is accepted. */
async function target(form: FormData) {
  const st = await currentStudent();
  const item = await getContentById(String(form.get("contentId") ?? ""));
  if (!st || !item || !(await isAssigned(st.c.id, [item.id]))) redirect("/class");
  return { st, item };
}

export async function markDoneAction(form: FormData) {
  const { st, item } = await target(form);
  await markProgress(st.s.id, st.c.id, item.id, true);
  revalidatePath("/class");
  redirect(`/lessons/${item.slug}?done=1#finish`);
}

export async function undoDoneAction(form: FormData) {
  const { st, item } = await target(form);
  await unmarkDone(st.s.id, item.id);
  revalidatePath("/class");
  redirect(`/lessons/${item.slug}#finish`);
}
