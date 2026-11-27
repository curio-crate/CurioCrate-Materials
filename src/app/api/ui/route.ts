import { NextResponse, type NextRequest } from "next/server";
import { redirectTo, sameOrigin } from "@/lib/http";
import { OLD_VIEW_COOKIE } from "@/lib/teacher-ui";

/** "Use the old view" / "Use the new view": a two-week escape hatch while teachers get used to the new layout. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const view = String((await req.formData()).get("view") ?? "new");
  const res = redirectTo(view === "old" ? "/dashboard" : "/teach");
  if (view === "old") res.cookies.set(OLD_VIEW_COOKIE, "old", { path: "/", maxAge: 14 * 86400, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  else res.cookies.delete(OLD_VIEW_COOKIE);
  return res;
}
