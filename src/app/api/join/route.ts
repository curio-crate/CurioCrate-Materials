import type { NextRequest } from "next/server";
import { cleanStudentName, joinClass, lookupClass, STUDENT_COOKIE } from "@/lib/classes";
import { features } from "@/lib/features";
import { redirectTo } from "@/lib/http";
import { allow } from "@/lib/rate-limit";

// The last step of joining a class. Where the class asks for names, a first name and last initial are required and
// checked here (letters only); nothing else about the student is accepted.
export async function POST(req: NextRequest) {
  if (!features.studentSignups) return redirectTo("/join?error=signups_paused");
  if (!(await allow("join"))) return redirectTo("/join?error=slow_down");
  const form = await req.formData();
  const cls = await lookupClass(String(form.get("code") ?? ""));
  if (!cls) return redirectTo("/join?error=code");
  let name: string | null = null;
  if (cls.asksName) {
    name = cleanStudentName(String(form.get("first") ?? ""), String(form.get("initial") ?? ""));
    if (!name) return redirectTo(`/join/${cls.code}?error=name`);
  }
  const joined = await joinClass(cls.code, name);
  if (!joined) return redirectTo("/join?error=code");
  if (joined.full) return redirectTo(`/join?error=${joined.paused ? "paused" : "full"}`);
  const res = redirectTo("/class?joined=1");
  res.cookies.set(STUDENT_COOKIE, joined.token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.E2E, path: "/", maxAge: 180 * 86400 });
  return res;
}
