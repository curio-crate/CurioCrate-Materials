import Link from "next/link";
import { auditFacets, queryAudit } from "@/lib/audit-log";
import { requireAdmin } from "@/lib/auth/viewer";
import { LocalTime } from "../LocalTime";
import { StudioHead } from "../StudioHead";
import styles from "../admin.module.css";

export const metadata = { title: "Audit log" };

// Every recorded action (Studio and teacher side), newest first, with filters, paging and CSV export (Phase 5).
export default async function AuditPage(props: PageProps<"/admin/audit">) {
  await requireAdmin("audit");
  const sp = await props.searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const f = { actor: str("actor"), action: str("action"), target: str("target"), from: str("from"), to: str("to"), page: Number(str("page")) || 1 };
  const [{ rows, total, page, pages }, facets] = await Promise.all([queryAudit(f), auditFacets()]);
  const qs = (p: Record<string, string | number>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, page: "", ...p })) if (v) u.set(k, String(v));
    return u.toString();
  };
  return (
    <>
      <StudioHead title="Audit log" sub={`${total.toLocaleString()} recorded action${total === 1 ? "" : "s"}. Rows are kept for as long as the account exists; nothing in Studio deletes them.`}>
        <a className="btn btn-sm" href={`/admin/audit/audit.csv?${qs({})}`}>
          Download CSV
        </a>
      </StudioHead>
      <form action="/admin/audit" className="st-card st-fields" style={{ marginBottom: 20, alignItems: "end" }}>
        <div className="field">
          <label className="label" htmlFor="a-actor">
            Who
          </label>
          <select id="a-actor" name="actor" className="select" defaultValue={f.actor}>
            <option value="">Anyone</option>
            {facets.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.username})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="a-action">
            Action
          </label>
          <select id="a-action" name="action" className="select" defaultValue={f.action}>
            <option value="">Any action</option>
            {facets.actions.map((a) => (
              <option key={a} value={a}>
                {a}.*
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="a-target">
            Record
          </label>
          <select id="a-target" name="target" className="select" defaultValue={f.target}>
            <option value="">Any record</option>
            {facets.targets.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="a-from">
            From
          </label>
          <input id="a-from" type="date" name="from" className="input" defaultValue={f.from} />
        </div>
        <div className="field">
          <label className="label" htmlFor="a-to">
            To
          </label>
          <input id="a-to" type="date" name="to" className="input" defaultValue={f.to} />
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-solid btn-sm">Filter</button>
          <Link className="btn btn-sm" href="/admin/audit">
            Clear
          </Link>
        </div>
      </form>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Who</th>
              <th scope="col">Action</th>
              <th scope="col">Record</th>
              <th scope="col">School</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, orgName, adminName }) => (
              <tr key={a.id}>
                <td className={styles.mono}>
                  <LocalTime iso={a.createdAt.toISOString()} />
                </td>
                <td>
                  {adminName ?? a.actorEmail ?? "system"}
                  {adminName && a.actorEmail && <span className="hint"> · {a.actorEmail}</span>}
                </td>
                <td>{a.action}</td>
                <td className="hint">{a.targetType}</td>
                <td>{orgName ?? "—"}</td>
                <td className="hint" style={{ maxWidth: 360, wordBreak: "break-word" }}>
                  {Object.keys(a.details).length ? JSON.stringify(a.details) : "—"}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6} className="st-empty">
                  Nothing matches these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="row" style={{ gap: 8, marginTop: 16, alignItems: "center" }} aria-label="Pages">
          {page > 1 && (
            <Link className="btn btn-sm" href={`/admin/audit?${qs({ page: page - 1 })}`}>
              Newer
            </Link>
          )}
          <span className="hint">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link className="btn btn-sm" href={`/admin/audit?${qs({ page: page + 1 })}`}>
              Older
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
