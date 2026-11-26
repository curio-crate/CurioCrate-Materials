import { beforeAll, describe, expect, it } from "vitest";
import { allow, LIMITS } from "@/lib/rate-limit";
import { freshDb } from "./helpers/db";

describe("rate limits", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("allows up to the budget per client and bucket, then refuses", async () => {
    for (let i = 0; i < LIMITS.checkout.max; i++) expect(await allow("checkout", "203.0.113.7")).toBe(true);
    expect(await allow("checkout", "203.0.113.7")).toBe(false);
    expect(await allow("checkout", "203.0.113.8")).toBe(true); // another client
    expect(await allow("redeem", "203.0.113.7")).toBe(true); // another bucket
  });
});
