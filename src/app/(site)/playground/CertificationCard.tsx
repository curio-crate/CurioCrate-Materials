import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { BAR_TEXT, CRITERIA, CRITERION, scoreSummary, type Certification } from "@/lib/lab-studio/rules";
import type { SubmissionDTO } from "@/lib/lab-studio/submissions";
import styles from "./playground.module.css";

type Sub = SubmissionDTO & { projectId: string; title: string };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Where a designer stands: not certified, waiting, asked for changes, certified or revoked, and what to do next. */
export function CertificationCard({ certification, note, submissions, hasLab }: { certification: Certification; note: string; submissions: Sub[]; hasLab: boolean }) {
  const waiting = submissions.find((s) => s.status === "submitted");
  const last = submissions.find((s) => s.reviews.length > 0);
  const badge = certification === "certified" ? { cls: "badge-free", text: "Certified" } : certification === "revoked" ? { cls: "badge-danger", text: "Certification revoked" } : { cls: "badge-plain", text: "Not certified yet" };
  return (
    <aside className={`card ${styles.cert}`} aria-labelledby="cert-h">
      <div className={styles.certHead}>
        <h2 id="cert-h" className="h3">
          Certification
        </h2>
        <span className={`badge ${badge.cls}`}>{badge.text}</span>
      </div>
      {certification === "revoked" && note && (
        <p>
          <b>Reason:</b> {note}
        </p>
      )}
      <p className={styles.next}>
        {certification === "certified"
          ? "Open a lab and choose Submit for publishing. We review each one before it goes live."
          : waiting
            ? `We're reviewing “${waiting.title}” (version ${waiting.version}, sent ${day(waiting.createdAt)}). You can keep practicing.`
            : last?.status === "changes_requested"
              ? `Make the changes below in “${last.title}”, then submit it again.`
              : last?.status === "rejected"
                ? "Read the feedback below, then submit this lab or a different one."
                : hasLab
                  ? "Open your best lab and choose Submit for certification. Once you're certified, you can submit labs for publishing."
                  : "Build a lab first. Then submit it to get certified, so your labs can be published."}
      </p>
      {certification !== "certified" && !waiting && last && (
        <Link href={`/playground/${last.projectId}`} className="btn btn-solid btn-sm">
          Open the lab
        </Link>
      )}
      {last ? <Feedback sub={last} /> : certification !== "certified" && (
        <div className={styles.how}>
          <h3 className="h4">What reviewers score</h3>
          <ul>
            {CRITERIA.map((c) => (
              <li key={c}>
                <Icon name="check" size={14} /> {CRITERION[c].label}
              </li>
            ))}
          </ul>
          <p className="hint">Each from 1 to 5. {BAR_TEXT}</p>
        </div>
      )}
    </aside>
  );
}

function Feedback({ sub }: { sub: Sub }) {
  const sum = scoreSummary(sub.reviews.map((r) => r.scores));
  return (
    <section className={styles.feedback} aria-labelledby="fb-h">
      <h3 id="fb-h" className="h4">
        Feedback on “{sub.title}”
      </h3>
      {sub.decisionNote && <p>{sub.decisionNote}</p>}
      <dl className={styles.scores}>
        {CRITERIA.map((c) => (
          <div key={c}>
            <dt>{CRITERION[c].label}</dt>
            <dd>
              {sum.averages![c]} <small>of 5</small>
            </dd>
          </div>
        ))}
      </dl>
      {sub.reviews.map((r, i) => (
        <details key={i} className={styles.review} open={sub.reviews.length === 1}>
          <summary>{sub.reviews.length === 1 ? "What the reviewer wrote" : `Reviewer ${i + 1}`}</summary>
          <p>{r.feedback.overall}</p>
          <dl>
            {CRITERIA.map((c) => (
              <div key={c}>
                <dt>
                  {CRITERION[c].label}, {r.scores[c]} of 5
                </dt>
                <dd>{r.feedback[c]}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </section>
  );
}
