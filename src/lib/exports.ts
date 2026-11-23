import "server-only";
import { formatCode } from "./codes";
import { env } from "./env";
import { partsTotal } from "./kit-parts";
import { getStudioKit, partsOf } from "./kit-studio";
import { getOrderWithCodes } from "./orders";

// Studio's spreadsheet exports, shared by the CSV downloads and "Open as Google Sheet" (same rows either way).

const cell = (s: string | number | null | undefined) => `"${String(s ?? "").replace(/"/g, '""')}"`;
const dollars = (cents: number | null) => (cents == null ? "" : (cents / 100).toFixed(2));
const toCsv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");

export type Export = { title: string; filename: string; rows: (string | number | null)[][]; csv: string };

/** The parts & pricing catalog of a physical kit. */
export async function partsExport(kitId: string): Promise<Export | null> {
  const kit = await getStudioKit(kitId);
  if (!kit) return null;
  const parts = await partsOf(kit.id);
  const rows: (string | number | null)[][] = [
    ["part", "quantity_per_kit", "unit_price_usd", "line_total_usd", "supplier"],
    ...parts.map((p) => [p.name, p.quantity, dollars(p.unitCostCents), p.unitCostCents == null ? "" : dollars(p.unitCostCents * p.quantity), p.supplier]),
    ["Cost per kit", "", "", dollars(partsTotal(parts).cents), ""],
  ];
  return { title: `${kit.name}: parts and pricing`, filename: `curiocrate-${kit.slug}-parts.csv`, rows, csv: toCsv(rows) };
}

/** The kit codes of an order. */
export async function codesExport(orderId: string): Promise<Export | null> {
  const data = await getOrderWithCodes(orderId);
  if (!data) return null;
  const rows = [
    ["code", "kit", "status", "redeem_url", "redeemed_school"],
    ...data.codes.map(({ code, kitName, orgName }) => [formatCode(code.code), kitName, code.status, `${env.appUrl()}/redeem?code=${formatCode(code.code)}`, orgName ?? ""]),
  ];
  const ref = (data.order.reference ?? orderId.slice(0, 8)).replace(/[^\w-]/g, "_");
  return { title: `Kit codes ${ref}`, filename: `curiocrate-codes-${ref}.csv`, rows, csv: toCsv(rows) };
}

export const csvResponse = (e: Export) =>
  new Response(e.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${e.filename}"`, "Cache-Control": "no-store" } });
