import type { NextRequest } from "next/server";
import { getCompanyAdmin } from "@/lib/auth/admin";
import { getViewer } from "@/lib/auth/viewer";
import { renderQuotePdf } from "@/lib/quote-pdf";
import { getQuote } from "@/lib/store";

/** The quote as a PDF: for a teacher at the quote's school, or for Studio staff. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/quotes/[id]/pdf">) {
  const { id } = await ctx.params;
  const v = await getViewer();
  const staff = !v && (await getCompanyAdmin());
  if (!v && !staff) return new Response("Sign in first.", { status: 401 });
  const row = await getQuote(id, staff ? "*" : (v?.org?.id ?? null));
  if (!row) return new Response("Not found.", { status: 404 });
  const pdf = await renderQuotePdf(row);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${row.q.number}.pdf"`, "Cache-Control": "private, no-store" } });
}
