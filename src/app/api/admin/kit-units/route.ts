import type { NextRequest } from "next/server";
import { studioActor } from "@/lib/auth/viewer";
import { createKitBatch } from "@/lib/store";

/** Makes a batch of kit boxes and returns their lid labels as CSV. The codes are shown this once and never again. */
export async function POST(req: NextRequest) {
  const a = await studioActor("codes");
  if (!a) return new Response("Not allowed.", { status: 403 });
  const form = await req.formData();
  const rows = await createKitBatch({ adminId: a.adminId, email: a.email }, String(form.get("sku") ?? "LMN-KIT"), Number(form.get("count") ?? 0), String(form.get("batch") ?? ""));
  const csv = ["serial,code,activate_at", ...rows.map((r) => `${r.serial},${r.code},https://materials.curiocrate.org/redeem?code=${r.code}`)].join("\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="kit-labels-${Date.now()}.csv"`, "Cache-Control": "no-store" } });
}
