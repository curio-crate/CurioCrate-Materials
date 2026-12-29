import { beforeAll, describe, expect, it } from "vitest";
import { randomNickname } from "@/lib/classes";
import { createStudentAccount, resetStudentPassword, studentResetLink, studentResetValid, studentSignIn } from "@/lib/students";
import { freshDb } from "./helpers/db";

describe("student password reset", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("works once with a signed, expiring link, and nothing new is stored", async () => {
    const made = await createStudentAccount({ email: "reset@example.test", password: "correct horse", nickname: randomNickname(), birthYear: 2008, birthMonth: 1, agree: true });
    expect(made.ok).toBe(true);
    expect(await studentResetLink("nobody@example.test", "http://x")).toBeNull();
    const link = (await studentResetLink(" RESET@example.test ", "http://x"))!;
    const t = decodeURIComponent(link.url.split("t=")[1]);
    expect(await studentResetValid(t)).toBe(true);
    expect(await studentResetValid(t.replace(/.$/, "0"))).toBe(false);
    expect(await resetStudentPassword(t, "short")).toMatchObject({ ok: false });
    expect(await resetStudentPassword(t, "a brand new password")).toEqual({ ok: true });
    expect(await studentResetValid(t)).toBe(false); // the password changed, so the link is dead
    expect((await studentSignIn("reset@example.test", "a brand new password")).ok).toBe(true);
    expect((await studentSignIn("reset@example.test", "correct horse")).ok).toBe(false);
  });
});
