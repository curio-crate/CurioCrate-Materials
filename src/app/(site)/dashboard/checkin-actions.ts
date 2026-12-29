"use server";

import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { track } from "@/lib/events";
import { saveCheckin } from "@/lib/pilot-metrics";

/** The pilot check-in: four quick answers after a class runs the lab. */
export async function checkinAction(form: FormData) {
  const v = await requireSchool("/dashboard");
  const wouldBuy = String(form.get("buy") ?? "");
  if (!["yes", "maybe", "no"].includes(wouldBuy)) redirect("/dashboard?checkin=missing#checkin");
  const minutes = Number(form.get("minutes"));
  await saveCheckin(v.teacher.id, { ran: form.get("ran") !== "no", setupMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.min(600, Math.round(minutes)) : null, broke: String(form.get("broke") ?? ""), wouldBuy: wouldBuy as "yes" | "maybe" | "no" });
  await track("checkin_submitted", { teacherId: v.teacher.id, orgId: v.org.id }, { wouldBuy });
  redirect("/dashboard?ok=Thanks.%20That%20helps%20a%20lot.");
}
