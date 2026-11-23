import type { NextRequest } from "next/server";
import { pkceChallenge } from "@/lib/auth/flow";
import { studioMember } from "@/lib/auth/viewer";
import { randomToken, signToken } from "@/lib/crypto";
import { authorizeUrl, driveConfigured } from "@/lib/google/drive";
import { redirectTo } from "@/lib/http";

// Starts connecting this Studio account to Google Drive (drive.file scope, offline access, PKCE).
const DRIVE_OAUTH_COOKIE = "cc_drive_oauth";

export async function GET(req: NextRequest) {
  const actor = await studioMember();
  if (!actor) return redirectTo("/company/login");
  if (!driveConfigured()) return redirectTo("/admin/account?drive=unconfigured#drive");
  const state = randomToken(16);
  const verifier = randomToken(32);
  const next = req.nextUrl.searchParams.get("next");
  const cookie = await signToken({ a: actor.adminId, s: state, v: verifier, n: next?.startsWith("/admin") ? next : "/admin/account#drive" }, 600, "drive-oauth");
  const res = redirectTo(authorizeUrl(state, pkceChallenge(verifier), null, req.nextUrl.origin), 307);
  res.cookies.set(DRIVE_OAUTH_COOKIE, cookie, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.E2E, path: "/api/admin/google", maxAge: 600 });
  return res;
}
