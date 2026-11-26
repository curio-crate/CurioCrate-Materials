import { SubmitButton } from "@/components/ui/SubmitButton";
import { requireAdmin } from "@/lib/auth/viewer";
import { listPrograms, schoolsNotIn } from "@/lib/pilot";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { addSchoolAction } from "./actions";

export const metadata = { title: "Pilot" };

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export default async function PilotPage(props: PageProps<"/admin/pilot">) {
  await requireAdmin("schools");
  const sp = await props.searchParams;
  const programs = await listPrograms();
  const options = await Promise.all(programs.map((p) => schoolsNotIn(p.program.id)));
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
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">School</th>
                  <th scope="col">Free used</th>
                  <th scope="col">Paid ordered</th>
                  <th scope="col">Invite code</th>
                </tr>
              </thead>
              <tbody>
                {schools.map(({ ps, org }) => (
                  <tr key={org.id}>
                    <td>{org.name}</td>
                    <td>
                      {ps.freeUsed} / {ps.freeUnits}
                    </td>
                    <td>
                      {ps.paidOrdered} / {p.maxPaidPerSchool}
                    </td>
                    <td>
                      <code>{ps.inviteCode}</code>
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
