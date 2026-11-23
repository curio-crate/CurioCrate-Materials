import type { NextRequest } from "next/server";
import { studioMember } from "@/lib/auth/viewer";
import { safeEqual, verifyToken } from "@/lib/crypto";
import { connectWithCode } from "@/lib/google/drive";
import { redirectTo } from "@/lib/http";

const COOKIE = "cc_drive_oauth";

// Google sends the person back here after they allowed Drive access.
export async function GET(req: NextRequest) {
  const actor = await studioMember();
  if (!actor) return redirectTo("/company/login");
  const sp = req.nextUrl.searchParams;
  const st = await verifyToken<{ a: string; s: string; v: string; n: string }>(req.cookies.get(COOKIE)?.value, "drive-oauth");
  const back = (q: string) => {
    const res = redirectTo(`/admin/account?drive=${q}#drive`);
    res.cookies.delete({ name: COOKIE, path: "/api/admin/google" });
    return res;
  };
  if (sp.get("error")) return back("denied");
  if (!st || st.a !== actor.adminId || !safeEqual(st.s, sp.get("state") ?? "")) return back("expired");
  const r = await connectWithCode(actor.adminId, sp.get("code") ?? "", st.v, req.nextUrl.origin);
  if (!r.ok) return back(`error&msg=${encodeURIComponent(r.error)}`);
  const res = redirectTo(st.n.includes("?") || st.n.includes("#") ? st.n : `${st.n}?drive=connected`);
  res.cookies.delete({ name: COOKIE, path: "/api/admin/google" });
  return res;
}
