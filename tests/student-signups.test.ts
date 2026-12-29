import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createClass } from "@/lib/classes";
import { features } from "@/lib/features";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

vi.mock("server-only", () => ({}));

beforeAll(async () => {
  await freshDb();
});
afterEach(() => {
  features.studentSignups = true;
});

const joinRequest = (code: string) => {
  const body = new FormData();
  body.set("code", code);
  return new NextRequest("http://localhost/api/join", { method: "POST", body });
};

describe("STUDENT_SIGNUPS_ENABLED", () => {
  it("is on by default, which is today's behavior", () => {
    expect(features.studentSignups).toBe(true);
  });

  it("when off, a class-code join is refused and nothing is created; when on, it works as before", async () => {
    const { POST } = await import("@/app/api/join/route");
    const t = await makeTeacher();
    const cls = await createClass(t.id, t.orgId!, "Signups");

    features.studentSignups = false;
    const off = await POST(joinRequest(cls.classCode));
    expect(off.headers.get("location")).toBe("/join?error=signups_paused");
    expect(off.headers.get("set-cookie")).toBeNull();

    features.studentSignups = true;
    const on = await POST(joinRequest(cls.classCode));
    expect(on.headers.get("location")).toBe("/class?joined=1");
    expect(on.headers.get("set-cookie")).toContain("cc_student=");
  });
});
