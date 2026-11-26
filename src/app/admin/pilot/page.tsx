import { SubmitButton } from "@/components/ui/SubmitButton";
import { requireAdmin } from "@/lib/auth/viewer";
import { listPrograms, schoolsNotIn } from "@/lib/pilot";
import { pilotMetrics } from "@/lib/pilot-metrics";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { addSchoolAction, setDomainAction } from "./actions";

export const metadata = { title: "Pilot" };

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function PilotPage(props: PageProps<"/admin/pilot">) {
  await requireAdmin("schools");
  const sp = await props.searchParams;
  const programs = await listPrograms();
  const options = await Promise.all(programs.map((p) => schoolsNotIn(p.program.id)));
  const metrics = await Promise.all(programs.map((p) => pilotMetrics(p.program.key)));
  return (
    <>
      <Notice sp={sp} />
      <h1 className={`h2 ${styles.title}`}>Pilot programs</h1>
      {programs.map(({ program: p, schools }, i) => (
        <section key={p.id} style={{ marginBottom: 32 }}>
          <h2 className="h3">{p.name}</h2>
          <p className="muted">
            {day(p.startsAt)} to {day(p.endsAt)} · orders {day(p.orderOpensAt)} to {day(p.orderClosesAt)} · {p.freePerSchool} free per school, up to {p.maxPaidPerSchool} more · {p.planGrant ? `${p.planGrant} plan free until ${day(p.planUntil ?? p.endsAt)}` : "no plan grant"}
          </p>
          {metrics[i] && (
            <>
              <p style={{ fontSize: 20, margin: "12px 0 4px" }}>
                <b>
                  {metrics[i]!.total.converted} of {metrics[i]!.total.schools}
                </b>{" "}
                schools have placed a paid order (the headline number)
              </p>
              <p className="muted" style={{ margin: "0 0 8px" }}>
                {metrics[i]!.total.kitsDelivered} kits delivered · {metrics[i]!.total.teachersActive} teachers active (14 days) · {metrics[i]!.total.classes} classes ·{" "}
                {metrics[i]!.total.lessonsOn} lessons on · {metrics[i]!.total.lessonsDone} completed · {metrics[i]!.total.labsCompleted} labs · {metrics[i]!.total.checkins} check-ins · quotes {metrics[i]!.total.quotes} → POs{" "}
                {metrics[i]!.total.pos} → paid {metrics[i]!.total.paid} · refills {metrics[i]!.total.refills} ·{" "}
                <a href={`/api/admin/pilot-report?program=${p.key}`} className="text-link">
                  Download report (CSV)
                </a>
              </p>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">School</th>
                      <th scope="col">Teachers active</th>
                      <th scope="col">Classes</th>
                      <th scope="col">Lessons on / done</th>
                      <th scope="col">Check-ins (yes · maybe · no)</th>
                      <th scope="col">Quotes → POs → paid</th>
                      <th scope="col">Converted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics[i]!.rows.map((r) => (
                      <tr key={r.orgId}>
                        <td>{r.school}</td>
                        <td>{r.teachersActive}</td>
                        <td>{r.classes}</td>
                        <td>
                          {r.lessonsOn} / {r.lessonsDone}
                        </td>
                        <td>
                          {r.checkins} ({r.wouldBuy.yes} · {r.wouldBuy.maybe} · {r.wouldBuy.no})
                        </td>
                        <td>
                          {r.quotes} → {r.pos} → {r.paid}
                        </td>
                        <td>{r.converted ? "Yes" : "Not yet"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">School</th>
                  <th scope="col">Kits (free + ordered = total)</th>
                  <th scope="col">Can still order</th>
                  <th scope="col">Invite link</th>
                </tr>
              </thead>
              <tbody>
                {schools.map(({ ps, org }) => (
                  <tr key={org.id}>
                    <td>{org.name}</td>
                    <td>
                      {ps.freeUnits} + {ps.paidOrdered} = <b>{ps.freeUnits + ps.paidOrdered}</b>
                    </td>
                    <td>{Math.max(0, p.maxPaidPerSchool - ps.paidOrdered)}</td>
                    <td>
                      <code>{`${process.env.APP_URL ?? "https://materials.curiocrate.org"}/pilot/${ps.inviteCode}`}</code>
                    </td>
                  </tr>
                ))}
                {!schools.length && (
                  <tr>
                    <td colSpan={4} className="muted">
                      No schools yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <form action={setDomainAction} style={{ display: "flex", gap: 8, margin: "12px 0", flexWrap: "wrap", alignItems: "center" }}>
            <input type="hidden" name="program" value={p.id} />
            <label htmlFor={`dom-${p.id}`}>District email domain</label>
            <input id={`dom-${p.id}`} name="domain" defaultValue={p.emailDomain ?? ""} placeholder="abcusd.us" className="input" style={{ maxWidth: 220 }} />
            <SubmitButton className="btn" pendingText="Saving…">
              Save
            </SubmitButton>
            <span className="muted">Teachers signing in from this domain pick their pilot school in one tap.</span>
          </form>
          {options[i].length > 0 && (
            <form action={addSchoolAction} style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <input type="hidden" name="program" value={p.id} />
              <label className="sr-only" htmlFor={`org-${p.id}`}>
                School
              </label>
              <select id={`org-${p.id}`} name="org" className="input" required style={{ maxWidth: 360 }}>
                {options[i].map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <SubmitButton className="btn btn-solid" pendingText="Adding…">
                Add school
              </SubmitButton>
            </form>
          )}
        </section>
      ))}
    </>
  );
}
