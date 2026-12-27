import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { json } from "@/lib/http";
import { projectState } from "@/lib/lab-studio/editor-data";

/** Polled by the editor while a lab is open with other people: has anyone saved, commented, or has it been decided? */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/lab-studio/projects/[id]/state">) {
  const v = await getViewer();
  if (!v) return json({ error: "sign_in" }, 401);
  const state = await projectState(v.teacher.id, (await ctx.params).id);
  return state ? json(state) : json({ error: "not_found" }, 404);
}
