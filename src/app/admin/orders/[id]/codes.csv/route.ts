import { isAdmin } from "@/lib/auth/viewer";
import { codesExport, csvResponse } from "@/lib/exports";

export async function GET(_req: Request, ctx: RouteContext<"/admin/orders/[id]/codes.csv">) {
  if (!(await isAdmin("codes"))) return new Response("Forbidden", { status: 403 });
  const e = await codesExport((await ctx.params).id);
  return e ? csvResponse(e) : new Response("Not found", { status: 404 });
}
