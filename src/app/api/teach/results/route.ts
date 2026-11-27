import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { ownedClass } from "@/lib/classes";
import { resultsGrid, teachableKits, unitFor } from "@/lib/teach";
import { viewerAccess } from "@/lib/viewer-grants";

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The results grid for one of the teacher's classes, as a CSV (students down, lessons across). */
export async function GET(req: NextRequest) {
  const v = await getViewer();
  if (!v) return new Response("Sign in first.", { status: 401 });
  const c = await ownedClass(req.nextUrl.searchParams.get("class") ?? "", v.teacher.id);
  if (!c) return new Response("Not your class.", { status: 404 });
  const { grants } = await viewerAccess();
  const { owned, all } = await teachableKits(grants);
  const slug = req.nextUrl.searchParams.get("kit");
  const kit = all.find((k) => k.slug === slug) ?? owned[0] ?? all[0];
  const g = await resultsGrid(c.id, await unitFor({ id: kit.id, slug: kit.slug, name: kit.name }, c.id, grants));
  const word = { done: "Done", started: "Started", not_started: "" } as const;
  const lines = [["Student", ...g.lessons.map((l) => l.title)], ...g.students.map((s, i) => [s.displayName || s.nickname, ...g.cells[i].map((x) => word[x])])];
  return new Response(lines.map((r) => r.map(csvCell).join(",")).join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${c.name.replace(/[^\w -]/g, "")} results.csv"` },
  });
}
