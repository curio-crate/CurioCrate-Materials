import "server-only";
import Stripe from "stripe";
import type { entities } from "@/db/schema";

type Entity = Pick<typeof entities.$inferSelect, "key" | "stripeKeyEnv" | "stripeWebhookEnv">;

/**
 * Each seller has its own Stripe account: CKF's payments go to CKF, the company's to the company. The keys live in
 * env vars named on the entity (e.g. STRIPE_SECRET_KEY_CKF). Live keys are refused until the founders switch live
 * payments on with STORE_LIVE_PAYMENTS=1 (brief §10: live only after a full test-mode run and sign-off).
 */
export function stripeFor(entity: Entity): Stripe | null {
  const key = process.env[entity.stripeKeyEnv]?.trim();
  if (!key) return null;
  if (key.startsWith("sk_live") && process.env.STORE_LIVE_PAYMENTS !== "1") return null;
  return new Stripe(key, { apiVersion: undefined as unknown as Stripe.LatestApiVersion, maxNetworkRetries: 1 });
}

export function webhookSecretFor(entity: Entity) {
  return process.env[entity.stripeWebhookEnv]?.trim() || null;
}

export const cardAvailable = (entity: Entity) => stripeFor(entity) !== null;
