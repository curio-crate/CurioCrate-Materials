import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, assets, contentItems, kits, recordLinks } from "@/db/schema";
import { looksLikeVideo } from "./files";
import { ASSET_KINDS, ASSET_MAX_MB, assetKindOf, assetMime, type AssetKind } from "./assets-shared";
import { deleteObject, getObjectBytes, headObject } from "./storage";
import { studioAudit, type StudioActor } from "./studio-audit";
import { sniffImage } from "./team/people";

// The shared asset library (Phase 4): images, diagrams, videos and PDFs anyone in Studio can attach to kits and
// lessons. Rules in assets-shared.ts.

const UUID = /^[0-9a-f-]{36}$/i;
const MB = 1024 * 1024;

export const canManageAssets = (actor: StudioActor) => actor.role !== "viewer";

export function newAssetKey(name: string, thumb = false) {
  const safe = name.replace(/[^\w.-]/g, "_").slice(-80) || "asset";
  return `assets/${new Date().toISOString().slice(0, 7)}/${randomUUID()}-${thumb ? "thumb-" : ""}${safe}`;
}
export const isAssetKey = (k: string | null | undefined): k is string => !!k && /^assets\/\d{4}-\d{2}\/[0-9a-f-]{36}-[\w.-]+$/.test(k);

function looksRight(kind: AssetKind, head: Buffer) {
  if (kind === "image") return !!sniffImage(head);
  if (kind === "video") return looksLikeVideo(head);
  if (kind === "document") return head.subarray(0, 4).toString("latin1") === "%PDF";
  const t = head.toString("utf8").trimStart().toLowerCase();
  return t.startsWith("<svg") || t.startsWith("<?xml");
}

export type NewAsset = { key: string; name: string; fileName: string; thumbKey?: string | null; alt?: string; tags?: string[]; width?: number | null; height?: number | null; durationSec?: number | null; originalBytes?: number | null };

/** Checks the uploaded bytes (size and type) and records the asset. Rejected uploads are deleted from storage. */
export async function createAsset(actor: StudioActor, input: NewAsset) {
  if (!canManageAssets(actor)) return { ok: false as const, error: "Viewers can't add assets." };
  if (!isAssetKey(input.key) || (input.thumbKey && !isAssetKey(input.thumbKey))) return { ok: false as const, error: "Upload not found. Try again." };
  const kind = assetKindOf(input.fileName);
  const drop = async (error: string) => {
    await deleteObject(input.key).catch(() => {});
    if (input.thumbKey) await deleteObject(input.thumbKey).catch(() => {});
    return { ok: false as const, error };
  };
  if (!kind) return drop("That file type isn't supported in the library.");
  const head = await headObject(input.key);
  if (!head) return { ok: false as const, error: "The upload didn't reach storage. Try again." };
  if (head.size > ASSET_MAX_MB[kind] * MB) return drop(`${input.fileName} is larger than ${ASSET_MAX_MB[kind]} MB.`);
  const first = await getObjectBytes(input.key, 64);
  if (!first || !looksRight(kind, first)) return drop(`${input.fileName} isn't a real ${kind} file (it may be damaged or renamed).`);
  const d = await db();
  const [row] = await d
    .insert(assets)
    .values({
      kind,
      name: (input.name.trim() || input.fileName).slice(0, 160),
      alt: (input.alt ?? "").trim().slice(0, 300),
      fileKey: input.key,
      fileName: input.fileName.replace(/[^\w.-]/g, "_"),
      mime: assetMime(input.fileName),
      bytes: head.size,
      originalBytes: input.originalBytes ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      durationSec: input.durationSec ? Math.round(input.durationSec) : null,
      thumbKey: input.thumbKey ?? null,
      tags: (input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12),
      createdById: actor.adminId,
    })
    .returning();
  await studioAudit(actor, "asset.create", "asset", row.id, { name: row.name, kind, bytes: head.size });
  return { ok: true as const, id: row.id };
}

/** Where each asset is used (kits and lessons). */
async function usesOf(ids?: string[]) {
  const d = await db();
  const rows = await d
    .select({ assetId: recordLinks.assetId, targetType: recordLinks.targetType, targetId: recordLinks.targetId, kitName: kits.name, lessonTitle: contentItems.title })
    .from(recordLinks)
    .leftJoin(kits, and(eq(recordLinks.targetType, "kit"), eq(kits.id, recordLinks.targetId)))
    .leftJoin(contentItems, and(eq(recordLinks.targetType, "lesson"), eq(contentItems.id, recordLinks.targetId)))
    .where(eq(recordLinks.kind, "asset"));
  const out = new Map<string, { type: string; id: string; title: string }[]>();
  for (const r of rows) {
    if (!r.assetId || (ids && !ids.includes(r.assetId))) continue;
    out.set(r.assetId, [...(out.get(r.assetId) ?? []), { type: r.targetType, id: r.targetId, title: r.kitName ?? r.lessonTitle ?? "Deleted record" }]);
  }
  return out;
}

export async function listAssets(filter: { q?: string; kind?: string } = {}) {
  const d = await db();
  const kind = ASSET_KINDS.find((k) => k === filter.kind);
  const q = filter.q?.trim();
  const rows = await d
    .select({ a: assets, by: adminUsers.name })
    .from(assets)
    .leftJoin(adminUsers, eq(adminUsers.id, assets.createdById))
    .where(and(kind ? eq(assets.kind, kind) : undefined, q ? or(ilike(assets.name, `%${q}%`), ilike(assets.alt, `%${q}%`), ilike(assets.fileName, `%${q}%`)) : undefined))
    .orderBy(desc(assets.createdAt))
    .limit(300);
  const uses = await usesOf(rows.map((r) => r.a.id));
  return rows.map((r) => ({ ...r.a, byName: r.by ?? "Former member", uses: uses.get(r.a.id) ?? [] }));
}

export async function assetPicker() {
  const d = await db();
  return d.select({ id: assets.id, name: assets.name, kind: assets.kind }).from(assets).orderBy(desc(assets.createdAt)).limit(300);
}

export async function getAsset(id: string) {
  if (!UUID.test(id)) return null;
  const d = await db();
  const [a] = await d.select().from(assets).where(eq(assets.id, id));
  return a ?? null;
}

export async function updateAsset(actor: StudioActor, id: string, input: { name: string; alt: string; tags: string[] }) {
  if (!canManageAssets(actor)) return { ok: false as const, error: "Viewers can't change assets." };
  const a = await getAsset(id);
  if (!a) return { ok: false as const, error: "That asset no longer exists." };
  const d = await db();
  await d.update(assets).set({ name: input.name.trim().slice(0, 160) || a.name, alt: input.alt.trim().slice(0, 300), tags: input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12) }).where(eq(assets.id, id));
  await studioAudit(actor, "asset.update", "asset", id, { name: input.name });
  return { ok: true as const };
}

/** Deletes an asset and its files. Refused while any kit or lesson still uses it. */
export async function deleteAsset(actor: StudioActor, id: string) {
  if (!canManageAssets(actor)) return { ok: false as const, error: "Viewers can't delete assets." };
  const a = await getAsset(id);
  if (!a) return { ok: true as const, name: "" };
  const d = await db();
  const [{ n }] = await d.select({ n: count() }).from(recordLinks).where(eq(recordLinks.assetId, id));
  if (n > 0) return { ok: false as const, error: `“${a.name}” is used in ${n} kit${n === 1 ? "" : "s"} or lesson${n === 1 ? "" : "s"}. Unlink it there first.` };
  await d.delete(assets).where(eq(assets.id, id));
  await deleteObject(a.fileKey).catch(() => {});
  if (a.thumbKey) await deleteObject(a.thumbKey).catch(() => {});
  await studioAudit(actor, "asset.delete", "asset", id, { name: a.name });
  return { ok: true as const, name: a.name };
}
