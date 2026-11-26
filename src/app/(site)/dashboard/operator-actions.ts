"use server";

import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { answerOperatorChange } from "@/lib/separation";

export async function operatorAction(form: FormData) {
  const v = await requireSchool("/dashboard");
  const accept = form.get("decision") === "accept";
  await answerOperatorChange(v.teacher.id, accept);
  redirect(accept ? "/dashboard?ok=Thanks.%20Nothing%20else%20changes%20for%20your%20classes." : "/account?ok=Declined.%20You%20can%20export%20your%20school%27s%20data%20here.");
}
