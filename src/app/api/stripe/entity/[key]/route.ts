import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import type Stripe from "stripe";
import { db } from "@/db";
import { entities, stripeEvents } from "@/db/schema";
import { stripeFor, webhookSecretFor } from "@/lib/entity-stripe";
import { json } from "@/lib/http";
import { markQuotePaid } from "@/lib/store";
import { handleSubscriptionEvent } from "@/lib/subscriptions";

/**
 * Each seller's own Stripe webhook (e.g. /api/stripe/entity/ckf), verified with that seller's own secret. Every event
 * is handled once. CKF's webhook keeps working after separation day, for CKF's orders and refunds.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/stripe/entity/[key]">) {
  const { key } = await ctx.params;
  const d = await db();
  const [entity] = await d.select().from(entities).where(eq(entities.key, key));
  const secret = entity && webhookSecretFor(entity);
  const s = entity && stripeFor(entity);
  if (!entity || !secret || !s) return json({ error: "unknown seller" }, 404);
  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(payload, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return json({ error: "bad signature" }, 400);
  }
  const fresh = await d.insert(stripeEvents).values({ id: `${key}:${event.id}`, type: event.type }).onConflictDoNothing().returning();
  if (!fresh.length) return json({ duplicate: true });
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.kind === "quote" && session.metadata.entity === key && session.payment_status === "paid") return json({ paid: !!(await markQuotePaid(session.metadata.quoteId ?? "", session.id)) });
  }
  // Card subscriptions sold by this seller: created, renewed, cancelled.
  const sub = await handleSubscriptionEvent(event);
  if (sub) return json({ subscription: sub });
  if (event.type === "invoice.paid") {
    const inv = event.data.object as Stripe.Invoice;
    if (inv.metadata?.kind === "quote") {
      const { quotes } = await import("@/db/schema");
      await d.update(quotes).set({ paidAt: new Date() }).where(eq(quotes.invoiceId, inv.id ?? ""));
      return json({ invoicePaid: true });
    }
  }
  return json({ ignored: event.type });
}
