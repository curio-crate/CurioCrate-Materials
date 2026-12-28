import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

// Two websites from one app:
// - Materials (APP_URL, materials.curiocrate.org): the public site for teachers and students.
// - Studio (STUDIO_URL, studio.curiocrate.org): the company's back office (/admin, /company/login).
// Studio paths on the Materials host redirect to Studio. On the Studio host, "/" opens Studio, and public pages are
// served only to signed-in staff (so "Open as a teacher sees it" previews keep working); everyone else is sent to
// Materials. The Studio cookie is host-only, so it is never sent to materials.curiocrate.org.
// Without STUDIO_URL (local development, preview deployments) both are served from one host, as before.
//
// Studio sign-in: every /admin page and /api/admin route needs a validly signed Studio cookie. This is the fast check
// (signature + expiry, no database). The full check (live session row, active account) runs again in requireAdmin()
// inside every Studio page, server action and route handler.

const ADMIN_COOKIE = "cc_admin";
const STUDIO_PATH = /^\/(admin|company|api\/admin|api\/company)(\/|$)/;
const NEEDS_ADMIN = /^\/(admin|api\/admin)(\/|$)/;

function secret() {
  const s = process.env.SESSION_SECRET?.trim();
  if (s) return s;
  if (process.env.VERCEL_ENV) return null; // deployed without a secret: refuse everything
  return "dev-only-session-secret-change-me-0123456789abcdef";
}

function origin(name: "APP_URL" | "STUDIO_URL") {
  try {
    const v = process.env[name]?.trim();
    return v ? new URL(v) : null;
  } catch {
    return null;
  }
}

async function isStaff(req: NextRequest) {
  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  const key = secret();
  if (!token || !key) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(key), { audience: "company-admin", algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}

const noStore = { "Cache-Control": "no-store" };
const goTo = (base: URL, req: NextRequest, status: 307 | 308 = 307) => NextResponse.redirect(new URL(req.nextUrl.pathname + req.nextUrl.search, base), status);

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const app = origin("APP_URL");
  const studio = origin("STUDIO_URL");
  const host = req.headers.get("host");
  const split = !!app && !!studio && app.host !== studio.host;
  const onStudio = split && host === studio.host;
  const onApp = split && host === app.host;
  const studioPath = STUDIO_PATH.test(path);

  // Materials host: Studio lives on its own website now.
  if (onApp && studioPath) {
    if (path.startsWith("/api/")) return Response.json({ error: `Studio moved to ${studio!.origin}.` }, { status: 404, headers: noStore });
    return goTo(studio!, req, 308);
  }

  if (onStudio && !studioPath) {
    if (path === "/") return NextResponse.redirect(new URL("/admin", studio!), 307);
    // Public pages on the Studio host: staff previews only.
    if (!(await isStaff(req))) return path.startsWith("/api/") ? Response.json({ error: "Not found." }, { status: 404, headers: noStore }) : goTo(app!, req);
    return NextResponse.next({ headers: { ...noStore, "X-Robots-Tag": "noindex, nofollow" } });
  }

  if (NEEDS_ADMIN.test(path)) {
    const token = req.cookies.get(ADMIN_COOKIE)?.value;
    if (!(await isStaff(req))) {
      if (path.startsWith("/api/")) return Response.json({ error: "Studio sign-in required." }, { status: 401, headers: noStore });
      const res = NextResponse.redirect(new URL("/company/login", req.url), 303);
      if (token) res.cookies.delete(ADMIN_COOKIE);
      return res;
    }
    return NextResponse.next({ headers: { ...noStore, ...(onStudio && { "X-Robots-Tag": "noindex, nofollow" }) } });
  }

  if (onStudio) return NextResponse.next({ headers: { "X-Robots-Tag": "noindex, nofollow" } });
  return NextResponse.next();
}

// Everything except build assets, static brand files and the lab engine. A lab's sandboxed page never sends the Studio
// cookie, so on the Studio host the engine files would otherwise be redirected.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|icons/|lab-engine/).*)"] };
