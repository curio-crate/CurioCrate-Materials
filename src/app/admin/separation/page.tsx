import { SubmitButton } from "@/components/ui/SubmitButton";
import { requireAdmin } from "@/lib/auth/viewer";
import { separationReport } from "@/lib/separation";
import styles from "../admin.module.css";
import { Notice } from "../Notice";
import { separationAction } from "./actions";

export const metadata = { title: "Separation day" };

/** Feb 26, 2027 checklist. Staff run it; it never runs by itself. Dry run first. */
export default async function SeparationPage(props: PageProps<"/admin/separation">) {
  await requireAdmin("security");
  const sp = await props.searchParams;
  const r = await separationReport();
  return (
    <>
      <Notice sp={sp} />
      <h1 className={`h2 ${styles.title}`}>Separation day</h1>
      <ol style={{ display: "grid", gap: 6, maxWidth: 760 }}>
        <li>
          New non-pilot sales and new subscriptions: <b>{r.defaultNow}</b> → <b>{r.defaultAfter}</b>.
        </li>
        <li>
          Unchanged: {r.unchanged.ckfQuotes} Connect Key Foundation quotes and orders. {r.unchanged.note}
        </li>
        <li>
          {r.subscriptionsActive} active plans keep working to their paid-through date. Renewals move to the company only after the school accepts its terms.
        </li>
        <li>
          {r.schoolsToNotify} schools get a one-time notice (accept or decline); {r.schoolsAccepted} have accepted so far. Student data moves only after acceptance.
        </li>
      </ol>
      {r.problems.length > 0 && (
        <div className="alert alert-warning" role="status">
          <b>Fix before the real run:</b>
          <ul>
            {r.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "end", marginTop: 16 }}>
        <form action={separationAction}>
          <input type="hidden" name="mode" value="dry" />
          <SubmitButton className="btn" pendingText="Checking…">
            Dry run (changes nothing)
          </SubmitButton>
        </form>
        <form action={separationAction} style={{ display: "flex", gap: 8, alignItems: "end" }}>
          <input type="hidden" name="mode" value="run" />
          <label>
            Type SEPARATE to confirm
            <input name="confirm" className="input" autoComplete="off" />
          </label>
          <SubmitButton className="btn btn-solid" pendingText="Running…">
            Run separation
          </SubmitButton>
        </form>
      </div>
    </>
  );
}
