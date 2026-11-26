import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { kitUnits, quotes } from "@/db/schema";
import { activeGrants } from "@/lib/access";
import { redeemCode } from "@/lib/redeem";
import { approveQuote, createKitBatch, createQuote, deliverQuote, hashCode, packQuote, shipQuote } from "@/lib/store";
import { POST as entityWebhook } from "@/app/api/stripe/entity/[key]/route";
import { freshDb } from "./helpers/db";
import { addColleague, makeTeacher } from "./helpers/factory";

const admin = { adminId: null, email: "staff@curiocrate.test" };

describe("kit boxes and fulfilment", () => {
  beforeAll(async () => {
    await freshDb();
  });

  it("makes a batch with hashed, random codes that activate once, for the whole school", async () => {
    const rows = await createKitBatch(admin, "LMN-KIT", 3, "2027-01");
    expect(rows).toHaveLength(3);
    expect(rows[0].code).toMatch(/^LMN-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(new Set(rows.map((r) => r.code)).size).toBe(3);
    const d = await db();
    const stored = await d.select().from(kitUnits);
    expect(stored.every((u) => u.codeHash.length === 64 && !rows.some((r) => u.codeHash.includes(r.code)))).toBe(true);
    const t = await makeTeacher();
    const colleague = await addColleague(t.orgId!, { approve: true });
    const r = await redeemCode(t.id, rows[0].code.toLowerCase());
    expect(r.ok).toBe(true);
    expect((await activeGrants({ kind: "teacher", teacherId: colleague.id, orgId: t.orgId })).kitIds.size).toBe(1);
    expect(await redeemCode(t.id, rows[0].code)).toMatchObject({ ok: false, error: "already_redeemed" });
    expect(hashCode("lmn-abcd-efgh-jkmn")).toBe(hashCode("LMNABCDEFGHJKMN"));
  });

  it("packs by serial, ships and delivers an approved order", async () => {
    const t = await makeTeacher();
    const rows = await createKitBatch(admin, "LMN-KIT", 2, "2027-02");
    const q = await createQuote(t.id, "luminol", 2, "po");
    await expect(packQuote(admin, q.id, [rows[0].serial])).rejects.toThrow(/Approve/);
    await approveQuote(admin, q.id);
    const packed = await packQuote(admin, q.id, [rows[0].serial, rows[1].serial.toLowerCase(), "LMN-999999"]);
    expect(packed).toEqual({ linked: 2, missing: ["LMN-999999"] });
    expect(await shipQuote(admin, q.id, "UPS", "1Z999")).toMatchObject({ carrier: "UPS", tracking: "1Z999" });
    expect(await deliverQuote(admin, q.id)).not.toBeNull();
    const d = await db();
    const units = await d.select().from(kitUnits).where(eq(kitUnits.quoteId, q.id));
    expect(units.map((u) => u.status)).toEqual(["delivered", "delivered"]);
  });
});

describe("card payment webhook, per seller", () => {
  const env = { STRIPE_SECRET_KEY_CKF: "sk_test_unit", STRIPE_WEBHOOK_SECRET_CKF: "whsec_unit_test_secret" };
  beforeAll(async () => {
    await freshDb();
    Object.assign(process.env, env);
  });
  afterAll(() => {
    for (const k of Object.keys(env)) delete process.env[k];
  });

  it("marks the quote paid and approved, once, only with the seller's own signature", async () => {
    const t = await makeTeacher();
    const q = await createQuote(t.id, "luminol", 4, "card");
    const d = await db();
    await d.update(quotes).set({ stripeSessionId: "cs_test_1" }).where(eq(quotes.id, q.id));
    const event = { id: "evt_1", type: "checkout.session.completed", data: { object: { id: "cs_test_1", payment_status: "paid", metadata: { kind: "quote", quoteId: q.id, entity: "ckf" } } } };
    const payload = JSON.stringify(event);
    const call = (sig: string) => entityWebhook(new Request("http://x/api/stripe/entity/ckf", { method: "POST", body: payload, headers: { "stripe-signature": sig } }) as never, { params: Promise.resolve({ key: "ckf" }) } as never);
    expect((await call("t=1,v1=forged")).status).toBe(400);
    const sig = new Stripe("sk_test_unit").webhooks.generateTestHeaderString({ payload, secret: env.STRIPE_WEBHOOK_SECRET_CKF });
    expect(await (await call(sig)).json()).toEqual({ paid: true });
    expect(await (await call(sig)).json()).toEqual({ duplicate: true });
    const [after] = await d.select().from(quotes).where(eq(quotes.id, q.id));
    expect(after.status).toBe("approved");
    expect(after.paidAt).not.toBeNull();
  });
});
