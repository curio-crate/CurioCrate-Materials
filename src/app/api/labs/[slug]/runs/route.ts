import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { currentStudent, isAssigned, saveLabRun } from "@/lib/classes";
import { gateContent } from "@/lib/guard";
import { json, sameOrigin } from "@/lib/http";
import { getLiveLab } from "@/lib/lab-studio/publications";
import { clampRun } from "@/lib/lab-studio/rules";
import { labBySlug } from "@/lib/labs";
import { allow } from "@/lib/rate-limit";
import { currentLearner } from "@/lib/students";
import { track } from "@/lib/events";

// Saves lab results. Values are numbers/short strings only; free text is never accepted from students.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/labs/[slug]/runs">) {
  const { slug } = await ctx.params;
  if (!sameOrigin(req)) return json({ error: "bad request" }, 400);
  if (!labBySlug(slug)) return savePlaygroundRun(req, slug);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const data: Record<string, number | string | boolean | number[]> = {};
  for (const [k, v] of Object.entries(body).slice(0, 12)) {
    if (typeof v === "number" || typeof v === "boolean") data[k.slice(0, 24)] = v;
    else if (typeof v === "string") data[k.slice(0, 24)] = v.replace(/[^\w\s.,/>()%$-]/g, "").slice(0, 80);
    else if (Array.isArray(v)) data[k.slice(0, 24)] = v.filter((x) => typeof x === "number").slice(0, 12) as number[];
  }
  const st = await currentStudent();
  if (st) {
    const run = await saveLabRun(slug, data, { classId: st.c.id, studentSessionId: st.s.id });
    await track("lab_completed", { teacherId: st.c.teacherId, orgId: st.c.orgId ?? null }, { lab: slug }); // counts only, no student id
    return json(run);
  }
  const v = await getViewer();
  if (v) return json(await saveLabRun(slug, data, { teacherId: v.teacher.id }));
  // Free student accounts can run labs, but their results aren't stored (no class to report to).
  if (await currentLearner()) return json({ saved: false });
  return json({ error: "sign_in" }, 401);
}

/**
 * A Playground lab's result. It comes from a sandboxed frame that may run a designer's code, so only counts and answers
 * to the lab's own questions are kept (clampRun), and only for someone who may open the lab.
 */
async function savePlaygroundRun(req: NextRequest, slug: string) {
  const lab = await getLiveLab(slug);
  if (!lab) return json({ error: "bad request" }, 400);
  const gate = await gateContent(lab.contentSlug);
  if (!gate.ok) return json({ error: gate.reason }, gate.status);
  const raw = await req.text();
  if (raw.length > 20_000) return json({ error: "bad request" }, 400);
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const data = clampRun(lab.spec, body);
  const st = await currentStudent();
  if (st && (await isAssigned(st.c.id, [gate.content.id]))) {
    if (!(await allow("labRun", st.s.id))) return json({ error: "too_many" }, 429);
    await saveLabRun(slug, data, { classId: st.c.id, studentSessionId: st.s.id });
    await track("lab_completed", { teacherId: st.c.teacherId, orgId: null }, { lab: slug }); // counts only, no student id
    return json({ saved: true });
  }
  if (gate.who.teacherId) {
    if (!(await allow("labRun", gate.who.teacherId))) return json({ error: "too_many" }, 429);
    await saveLabRun(slug, data, { teacherId: gate.who.teacherId });
    return json({ saved: true });
  }
  return json({ saved: false }); // free student accounts and Studio previews: nothing is stored
}
