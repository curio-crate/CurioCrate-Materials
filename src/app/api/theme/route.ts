import { NextResponse, type NextRequest } from "next/server";
import { redirectTo, sameOrigin } from "@/lib/http";
import { siteTheme, THEME_COOKIE } from "@/lib/theme";

// Light / Dark / Match device, from the footer. A plain form post, so it works without JavaScript.
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const theme = siteTheme(String((await req.formData()).get("theme") ?? ""));
  let back = "/";
  try {
    const ref = new URL(req.headers.get("referer") ?? "");
    if (ref.host === req.headers.get("host")) back = ref.pathname + ref.search;
  } catch {}
  const res = redirectTo(back);
  if (theme === "auto") res.cookies.delete(THEME_COOKIE);
  else res.cookies.set(THEME_COOKIE, theme, { sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.E2E, path: "/", maxAge: 365 * 86400 });
  return res;
}
