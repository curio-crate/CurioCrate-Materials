import type { NextRequest } from "next/server";
import { isAdmin } from "@/lib/auth/viewer";
import { queryAudit } from "@/lib/audit-log";

const cell = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;

// The audit log as a spreadsheet, with the same filters as the page (Admins only). Up to 10,000 rows per export.
export async function GET(req: NextRequest) {
  if (!(await isAdmin("audit"))) return new Response("Forbidden", { status: 403 });
  const sp = req.nextUrl.searchParams;
  const { rows } = await queryAudit({ actor: sp.get("actor") ?? "", action: sp.get("action") ?? "", target: sp.get("target") ?? "", from: sp.get("from") ?? "", to: sp.get("to") ?? "" }, 10_000);
  const lines = [
    ["when_utc", "who", "account", "action", "target_type", "target_id", "school", "details"],
    ...rows.map(({ a, orgName, adminName }) => [a.createdAt.toISOString(), adminName ?? "", a.actorEmail ?? "system", a.action, a.targetType, a.targetId ?? "", orgName ?? "", JSON.stringify(a.details)]),
  ];
  return new Response(lines.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="curiocrate-audit-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
