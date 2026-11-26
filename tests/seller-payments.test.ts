import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entities, quotes } from "@/db/schema";
import { createQuote, currentSeller, listPrice, refundQuote } from "@/lib/store";
import { freshDb } from "./helpers/db";
import { makeTeacher } from "./helpers/factory";

// A fake Stripe that records which seller's key each call used.
const calls: { key: string; what: string; args: unknown }[] = [];
vi.mock("stripe", () => {
  class Stripe {
    constructor(public key: string) {}
    checkout = { sessions: { retrieve: async (id: string) => (calls.push({ key: this.key, what: "session", args: id }), { payment_intent: "pi_123" }) } };
    refunds = { create: async (args: unknown) => (calls.push({ key: this.key, what: "refund", args }), { id: "re_1" }) };
  }
  return { default: Stripe };
});

const admin = { adminId: null, email: "staff@curiocrate.test" };

describe("payments go to the seller who sold", () => {
  beforeAll(async () => {
    await freshDb();
    Object.assign(process.env, { STRIPE_SECRET_KEY_CKF: "sk_test_ckf", STRIPE_SECRET_KEY_COMPANY: "sk_test_company" });
  });
  afterAll(() => {
    delete process.env.STRIPE_SECRET_KEY_CKF;
    delete process.env.STRIPE_SECRET_KEY_COMPANY;
  });

  it("prices plans from the price book and refunds a CKF order through CKF, even after separation", async () => {
    expect(await listPrice("SUB-TEACHER")).toBe(7900);
    expect((await currentSeller())?.key).toBe("ckf");
    const t = await makeTeacher();
    const q = await createQuote(t.id, "luminol", 3, "card");
    const d = await db();
    await d.update(quotes).set({ stripeSessionId: "cs_1", paidAt: new Date(), status: "approved" }).where(eq(quotes.id, q.id));
    // separation day: the company becomes the seller for new sales
    await d.update(entities).set({ isDefault: false }).where(eq(entities.key, "ckf"));
    await d.update(entities).set({ isDefault: true, active: true, legalName: "CurioCrate Inc." }).where(eq(entities.key, "company"));
    expect((await currentSeller())?.key).toBe("company");
    expect(await refundQuote(admin, q.id, "changed plans")).toMatchObject({ ok: true });
    expect(calls.map((c) => c.key)).toEqual(["sk_test_ckf", "sk_test_ckf"]); // CKF's own account
    expect(await refundQuote(admin, q.id, "again")).toMatchObject({ ok: false });
    const [after] = await d.select().from(quotes).where(eq(quotes.id, q.id));
    expect(after.status).toBe("refunded");
    // new orders now come from the company
    const q2 = await createQuote(t.id, "luminol", 2, "po");
    const [company] = await d.select().from(entities).where(eq(entities.key, "company"));
    expect(q2.entityId).toBe(company.id);
  });
});
