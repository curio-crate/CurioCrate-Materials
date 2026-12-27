import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { labPublications } from "@/db/schema";

// The link between a published Playground lab and its row in content_items. Kept apart from publications.ts so the
// content, class and Studio lesson code can use it without importing the rest.

/** Library items that came from the Playground, live or not. */
export const playgroundContentIds = cache(async () => {
  const d = await db();
  const rows = await d.select({ id: labPublications.contentId }).from(labPublications).where(isNotNull(labPublications.contentId));
  return new Set(rows.map((r) => r.id!));
});

/** Library items whose Playground lab has been unpublished: hidden from teachers and students everywhere. */
export const hiddenLabContentIds = cache(async () => {
  const d = await db();
  const rows = await d.select({ id: labPublications.contentId }).from(labPublications).where(and(eq(labPublications.live, false), isNotNull(labPublications.contentId)));
  return new Set(rows.map((r) => r.id!));
});

/** True for a library item that came from the Playground. Those are published and unpublished in Studio's Labs only. */
export async function isPlaygroundContent(contentId: string) {
  const d = await db();
  const [r] = await d.select({ id: labPublications.id }).from(labPublications).where(eq(labPublications.contentId, contentId)).limit(1);
  return !!r;
}
export const MANAGED_IN_LABS = "This lab was made in the Playground. Publish or unpublish it in Labs.";
