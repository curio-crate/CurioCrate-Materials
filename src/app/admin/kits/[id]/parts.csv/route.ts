import { isAdmin } from "@/lib/auth/viewer";
import { csvResponse, partsExport } from "@/lib/exports";

// The parts & pricing catalog of a physical kit as a spreadsheet (Product Officers).
export async function GET(_req: Request, ctx: RouteContext<"/admin/kits/[id]/parts.csv">) {
  if (!(await isAdmin("kits"))) return new Response("Forbidden", { status: 403 });
  const e = await partsExport((await ctx.params).id);
  return e ? csvResponse(e) : new Response("Not found", { status: 404 });
}
