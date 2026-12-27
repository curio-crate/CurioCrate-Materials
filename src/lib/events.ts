import "server-only";
import { db } from "@/db";
import { events } from "@/db/schema";

/** The events the brief asks for (§9). Teacher and school ids only; props never hold student content. */
export type EventName =
  | "pilot_invite_accepted"
  | "class_created"
  | "lesson_enabled"
  | "lab_completed"
  | "checkin_submitted"
  | "quote_created"
  | "po_uploaded"
  | "order_paid"
  | "refill_ordered"
  | "trial_started"
  | "subscription_started"
  | "subscription_renewed"
  | "kit_redeemed"
  | "school_license_added"
  | "referral_invite_sent"
  | "playground_lab_created"
  | "playground_lab_submitted"
  | "playground_lab_published";

/** Records an event. Never throws: analytics must not break what the teacher is doing. */
export async function track(name: EventName, who: { teacherId?: string | null; orgId?: string | null }, props: Record<string, string | number | boolean | null> = {}) {
  try {
    const d = await db();
    await d.insert(events).values({ name, teacherId: who.teacherId ?? null, orgId: who.orgId ?? null, props });
  } catch (e) {
    console.error("track failed", name, e);
  }
}
