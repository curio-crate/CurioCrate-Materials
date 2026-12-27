import "server-only";
import { chemContentSlug } from "@/content/chem-labs";
import { getContent } from "./content";
import { gateContent } from "./guard";

/**
 * Who may open a chemistry lab: whoever the access rule lets in (gateContent), plus anyone at all for the kit's free
 * sample lab, like the other kits' free labs. Used by the lab page and by the route that serves the lab's file.
 */
export async function labAccess(slug: string): Promise<{ ok: true } | { ok: false; status: 401 | 403 | 404; reason: string }> {
  const contentSlug = chemContentSlug(slug);
  const [gate, item] = await Promise.all([gateContent(contentSlug), getContent(contentSlug)]);
  if (gate.ok || (item?.isSample && item.requiredTier === "free")) return { ok: true };
  return { ok: false, status: gate.status, reason: gate.reason };
}
