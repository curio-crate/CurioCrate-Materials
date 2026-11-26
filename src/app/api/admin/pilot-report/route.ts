import { studioActor } from "@/lib/auth/viewer";
import { pilotMetrics, pilotReportCsv } from "@/lib/pilot-metrics";

/** The pilot report for CKF to publish (CC BY): aggregate only, no names, counts under 10 suppressed. */
export async function GET(req: Request) {
  const a = await studioActor("schools");
  if (!a) return new Response("Not allowed.", { status: 403 });
  const key = new URL(req.url).searchParams.get("program") ?? "abc-unified-luminol-2027";
  const m = await pilotMetrics(key);
  if (!m) return new Response("Unknown program.", { status: 404 });
  return new Response(pilotReportCsv(m), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${key}-report.csv"` } });
}
