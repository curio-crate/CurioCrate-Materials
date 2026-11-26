import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { adminMfa, adminUsers } from "@/db/schema";
import { adminLogin, confirmMfa, disableMfa, mfaStatus, startMfaSetup } from "@/lib/auth/admin";
import { base32, codeAt, openSecret, sealSecret, stepNow, verifyCode } from "@/lib/auth/totp";
import { freshDb } from "./helpers/db";

describe("TOTP", () => {
  it("matches the RFC 6238 test vector and accepts one step of drift", () => {
    const secret = base32(Buffer.from("12345678901234567890"));
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(codeAt(secret, Math.floor(59 / 30))).toBe("287082");
    expect(codeAt(secret, Math.floor(1111111109 / 30))).toBe("081804");
    const now = 1_800_000_000_000;
    expect(verifyCode(secret, codeAt(secret, stepNow(now) - 1), now)).toBe(stepNow(now) - 1);
    expect(verifyCode(secret, codeAt(secret, stepNow(now) - 3), now)).toBeNull();
    expect(openSecret(sealSecret(secret))).toBe(secret);
  });
});

describe("Studio two-step sign-in", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("asks for the code once set up, refuses wrong or reused codes, and can be turned off", async () => {
    expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1")).ok).toBe(true);
    const d = await db();
    const [u] = await d.select().from(adminUsers).where(eq(adminUsers.username, "CurioCrateAdmin"));
    const setup = (await startMfaSetup(u.id, u.username))!;
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\//);
    expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1")).ok).toBe(true); // not on until confirmed
    expect(await confirmMfa(u.id, "000000")).toBe(false);
    expect(await confirmMfa(u.id, codeAt(setup.secret, stepNow() - 1))).toBe(true);
    expect((await mfaStatus(u.id)).enabled).toBe(true);
    const [row] = await d.select().from(adminMfa).where(eq(adminMfa.adminId, u.id));
    expect(row.secretEnc).not.toContain(setup.secret);

    expect(await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1")).toMatchObject({ ok: false, needCode: true });
    expect(await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1", "123456")).toMatchObject({ ok: false });
    const code = codeAt(setup.secret, stepNow());
    expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1", code)).ok).toBe(true);
    expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1", code)).ok).toBe(false); // can't reuse a code

    expect(await disableMfa(u.id, "wrong")).toBe(false);
    expect(await disableMfa(u.id, "WeLuvCurie@3322")).toBe(true);
    expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "m1")).ok).toBe(true);
  });
});
