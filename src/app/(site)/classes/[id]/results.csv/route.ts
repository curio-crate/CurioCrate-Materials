import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { assignments, classProgress, classRoster, ownedClass, studentLabel } from "@/lib/classes";

const cell = (v: string) => (/[",\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${v.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : v);
const STATE = { todo: "Not started", opened: "Opened", done: "Done" };

// The class's progress grid as a spreadsheet: one row per student, one column per lesson that's switched on.
export async function GET(_req: NextRequest, ctx: RouteContext<"/classes/[id]/results.csv">) {
  const { id } = await ctx.params;
  const v = await getViewer();
  if (!v) return new Response("Sign in first.", { status: 401 });
  const c = await ownedClass(id, v.teacher.id);
  if (!c) return new Response("Not found.", { status: 404 });
  const [assigned, roster, progress] = await Promise.all([assignments(c.id), classRoster(c.id), classProgress(c.id)]);
  const rows = [
    ["Student", ...assigned.map((a) => a.item.title)],
    ...roster.map((st) => [studentLabel(st, c), ...assigned.map((a) => STATE[progress.get(st.id)?.get(a.item.id)?.state ?? "todo"])]),
  ];
  const name = c.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "class";
  return new Response(rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-progress.csv"`, "Cache-Control": "no-store" },
  });
}
