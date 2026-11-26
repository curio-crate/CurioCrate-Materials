import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { redirectTo } from "@/lib/http";
import { startCardCheckout } from "@/lib/store";
import { allow } from "@/lib/rate-limit";

/** Pay a quote by card, on the quote's seller's own Stripe account. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/quotes/[id]/checkout">) {
  const { id } = await ctx.params;
  if (!(await allow("checkout"))) return redirectTo(`/quotes/${id}?error=${encodeURIComponent("Too many tries. Wait ten minutes and try again.")}`, 303);
  const v = await getViewer();
  if (!v?.org) return redirectTo(`/signin?next=${encodeURIComponent(`/quotes/${id}`)}`, 303);
  const url = await startCardCheckout(id, v.org.id, req.nextUrl.origin).catch((e) => (console.error("checkout failed", e), null));
  return redirectTo(url ?? `/quotes/${id}?error=${encodeURIComponent("Card payment isn't available for this quote yet. Send a PO instead.")}`, 303);
}
