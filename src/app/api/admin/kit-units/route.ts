import { asc, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { kitUnits, skus } from "@/db/schema";
import { studioActor } from "@/lib/auth/viewer";
import { env } from "@/lib/env";
import { labelSheet } from "@/lib/labels";
import { createKitBatch } from "@/lib/store";

const html = (body: string) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

/**
 * Makes a batch of kit boxes. Returns printable lid labels (serial barcode + activation QR + code), or the same as
 * CSV. The codes are shown this once and never again (they're stored hashed).
 */
export async function POST(req: NextRequest) {
  const a = await studioActor("codes");
  if (!a) return new Response("Not allowed.", { status: 403 });
  const form = await req.formData();
  const skuKey = String(form.get("sku") ?? "LMN-KIT");
  const batch = String(form.get("batch") ?? "").trim() || new Date().toISOString().slice(0, 7);
  const rows = await createKitBatch({ adminId: a.adminId, email: a.email }, skuKey, Number(form.get("count") ?? 0), batch);
  if (form.get("output") === "csv") {
    const csv = ["serial,code,activate_at", ...rows.map((r) => `${r.serial},${r.code},${env.appUrl()}/redeem?code=${r.code}`)].join("\n");
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="kit-labels-${batch}.csv"`, "Cache-Control": "no-store" } });
  }
  const d = await db();
  const [sku] = await d.select({ name: skus.name }).from(skus).where(eq(skus.key, skuKey));
  return html(await labelSheet(rows.map((r) => ({ serial: r.serial, code: r.code, product: sku?.name ?? skuKey, batch })), { appUrl: env.appUrl(), title: `Kit labels ${batch}` }));
}

/** Serial-only labels for a batch (or one serial), to reprint any time: the barcode staff scan when packing. */
export async function GET(req: NextRequest) {
  const a = await studioActor("codes");
  if (!a) return new Response("Not allowed.", { status: 403 });
  const batch = req.nextUrl.searchParams.get("batch")?.trim() ?? "";
  if (!batch) return new Response("Name a batch: ?batch=2027-01", { status: 400 });
  const d = await db();
  const rows = await d.select({ serial: kitUnits.serial, batch: kitUnits.batch, product: skus.name }).from(kitUnits).innerJoin(skus, eq(skus.id, kitUnits.skuId)).where(eq(kitUnits.batch, batch)).orderBy(asc(kitUnits.serial));
  if (!rows.length) return new Response(`No boxes in batch ${batch}.`, { status: 404 });
  return html(await labelSheet(rows, { appUrl: env.appUrl(), title: `Serial labels ${batch}` }));
}
