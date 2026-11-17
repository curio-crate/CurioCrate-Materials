import type { NextRequest } from "next/server";
import { lookupClass, normalizeClassCode } from "@/lib/classes";
import { redirectTo } from "@/lib/http";

// Step 1 of joining: the code form (a plain GET, so it works without JavaScript) lands here, and a real code goes on
// to the confirm screen at /join/CODE.
export async function GET(req: NextRequest) {
  const code = normalizeClassCode(req.nextUrl.searchParams.get("code") ?? "");
  const cls = code ? await lookupClass(code) : null;
  return redirectTo(cls ? `/join/${cls.code}` : `/join?error=code${code ? `&code=${code}` : ""}`, 303);
}
