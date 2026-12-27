"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addCollaborator, addComment, getVersion, removeCollaborator, resolveComment, restoreVersion, saveVersion, setCollaboratorRole, submitLab, withdrawSubmission } from "../actions";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import type { EditorData } from "@/lib/lab-studio/editor-data";
import type { LabSpec } from "@/lib/lab-studio/spec";
import { useEditor } from "./context";
import styles from "./editor.module.css";
import { Field, SelectField, TextField } from "./fields";

const ROLES = [
  { value: "editor", label: "Can edit" },
  { value: "commenter", label: "Can comment" },
  { value: "viewer", label: "Can view" },
];
const STATUS: Record<string, string> = { submitted: "Waiting for review", changes_requested: "Changes requested", approved: "Approved", rejected: "Not approved", withdrawn: "Withdrawn" };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Props = { data: EditorData; flush: () => Promise<boolean>; onRestore: (spec: LabSpec, rev: number) => void; onPreview: (spec: LabSpec, number: number) => void };

/** Versions, people, comments, and sending the lab for certification or publishing. */
export function TeamPanel({ data, flush, onRestore, onPreview }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { issues, open } = useEditor();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ at: string; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [comment, setComment] = useState("");
  const id = data.project.id;
  const me = data.project.role;
  const canEdit = me === "owner" || me === "editor";

  /** Runs one action, shows its error next to the button that caused it, and refreshes the page data. */
  async function run<T extends { ok: boolean; error?: string }>(at: string, action: () => Promise<T>, done?: (r: Extract<T, { ok: true }>) => void) {
    setBusy(at);
    setProblem(null);
    try {
      const r = await action();
      if (!r.ok) setProblem({ at, text: r.error ?? "That didn’t work. Try again." });
      else {
        done?.(r as Extract<T, { ok: true }>);
        router.refresh();
      }
    } catch {
      setProblem({ at, text: "We couldn’t reach Curiocrate. Check your connection and try again." });
    }
    setBusy(null);
  }
  const err = (at: string) =>
    problem?.at === at && (
      <p className={styles.inlineIssue} data-level="error" role="alert">
        {problem.text}
      </p>
    );

  const openSubmission = data.submissions.find((s) => s.status === "submitted");
  const certified = data.designer.certification === "certified";
  const errors = issues.filter((i) => i.level === "error").length;
  const submit = (kind: "certification" | "publish") =>
    run(`submit`, async () => {
      if (!(await flush())) return { ok: false as const, error: "Save your changes first, then submit." };
      return submitLab({ id, kind });
    }, () => toast(kind === "publish" ? "Sent for publishing" : "Sent for certification"));

  return (
    <>
      <section className={styles.block}>
        <h3>Send to Curiocrate</h3>
        {data.live && (
          <p className={styles.fieldHint}>
            Version {data.live.version} is live. <a href={`/labs/${data.live.slug}`}>Open it</a>
          </p>
        )}
        {openSubmission ? (
          <>
            <p>
              Version {openSubmission.version} is waiting for {openSubmission.kind === "publish" ? "a publishing decision" : "a certification review"}. You can keep editing; reviewers see the version you sent.
            </p>
            {me === "owner" && (
              <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => run("submit", () => withdrawSubmission({ submissionId: openSubmission.id }))}>
                Withdraw it
              </button>
            )}
          </>
        ) : me !== "owner" ? (
          <p className={styles.fieldHint}>Only the lab’s owner can submit it.</p>
        ) : (
          <>
            <p className={styles.fieldHint}>
              {certified
                ? "You’re a certified designer. A Product Officer or Admin approves every lab before it goes live."
                : data.designer.certification === "revoked"
                  ? "Your certification was withdrawn. You can keep practicing and submit a lab to be certified again."
                  : "Submit a lab to become a certified designer. Reviewers score its scientific accuracy, safety, learning value and usability, and write feedback."}
            </p>
            {errors > 0 && (
              <p className={styles.inlineIssue} data-level="error">
                {errors === 1 ? "1 problem" : `${errors} problems`} to fix first.{" "}
                <button type="button" className="text-link" onClick={() => open("checks")}>
                  See checks
                </button>
              </p>
            )}
            <button type="button" className="btn btn-sm btn-solid" disabled={!!busy || errors > 0} aria-busy={busy === "submit" || undefined} onClick={() => submit(certified ? "publish" : "certification")}>
              {certified ? "Submit for publishing" : "Submit for certification"}
            </button>
          </>
        )}
        {err("submit")}
      </section>

      {data.submissions.some((s) => s.reviews.length || s.decisionNote) && (
        <section className={styles.block}>
          <h3>Feedback</h3>
          {data.submissions
            .filter((s) => s.reviews.length || s.decisionNote)
            .map((s) => (
              <article key={s.id} className={styles.feedback}>
                <h4>
                  Version {s.version}, {s.kind === "publish" ? "publishing" : "certification"}: {STATUS[s.status] ?? s.status}
                </h4>
                {s.decisionNote && <p>{s.decisionNote}</p>}
                {s.reviews.map((r, i) => (
                  <dl key={i}>
                    {(["accuracy", "safety", "learning", "usability"] as const).map((k) => (
                      <div key={k}>
                        <dt>
                          {{ accuracy: "Scientific accuracy", safety: "Safety", learning: "Learning value", usability: "Usability" }[k]} <b>{r.scores[k]} of 5</b>
                        </dt>
                        <dd>{r.feedback[k]}</dd>
                      </div>
                    ))}
                    {r.feedback.overall && (
                      <div>
                        <dt>Overall</dt>
                        <dd>{r.feedback.overall}</dd>
                      </div>
                    )}
                  </dl>
                ))}
              </article>
            ))}
        </section>
      )}

      <section className={styles.block}>
        <h3>Versions</h3>
        <p className={styles.fieldHint}>Your work saves by itself. Save a version to keep a point you can return to.</p>
        {canEdit && (
          <form
            className={styles.inlineForm}
            onSubmit={(e) => {
              e.preventDefault();
              void run("version", async () => ((await flush()) ? saveVersion({ id, note }) : { ok: false as const, error: "Your latest changes aren’t saved yet. Try again in a moment." }), (r) => {
                setNote("");
                toast(`Saved version ${r.number}`);
              });
            }}
          >
            <TextField label="What changed" max={200} value={note} onChange={setNote} placeholder="Optional" />
            <button type="submit" className="btn btn-sm" disabled={!!busy}>
              Save version
            </button>
          </form>
        )}
        {err("version")}
        <ol className={styles.versions}>
          {data.versions.map((v) => (
            <li key={v.number}>
              <span>
                <b>Version {v.number}</b> {v.note}
                <small>
                  {v.author}, {day(v.createdAt)}
                </small>
              </span>
              <button type="button" className="btn btn-xs" disabled={!!busy} onClick={() => run("version", () => getVersion({ id, number: v.number }), (r) => onPreview(r.spec, v.number))}>
                Preview
              </button>
              {canEdit && (
                <button type="button" className="btn btn-xs" disabled={!!busy} onClick={() => run("version", async () => ((await flush()) ? restoreVersion({ id, number: v.number }) : { ok: false as const, error: "Your latest changes aren’t saved yet. Try again in a moment." }), (r) => {
                  onRestore(r.spec, r.rev);
                  toast(`Restored version ${v.number}. Your previous draft was kept as a version.`);
                })}>
                  Restore
                </button>
              )}
            </li>
          ))}
        </ol>
        {!data.versions.length && <p className={styles.empty}>No versions yet.</p>}
      </section>

      <section className={styles.block}>
        <h3>People</h3>
        <ul className={styles.people}>
          {data.collaborators.map((c) => (
            <li key={c.teacherId}>
              <span>
                <b>{c.name}</b>
                <small>{c.email}</small>
              </span>
              {me === "owner" ? (
                <>
                  <SelectField label={`Access for ${c.name}`} value={c.role} options={ROLES} onChange={(v) => run("people", () => setCollaboratorRole({ id, teacherId: c.teacherId, role: v as "editor" | "commenter" | "viewer" }))} />
                  <button type="button" className={styles.iconBtn} aria-label={`Remove ${c.name}`} disabled={!!busy} onClick={() => run("people", () => removeCollaborator({ id, teacherId: c.teacherId }))}>
                    <Icon name="x" size={14} />
                  </button>
                </>
              ) : (
                <small>{ROLES.find((r) => r.value === c.role)?.label}</small>
              )}
            </li>
          ))}
        </ul>
        {me === "owner" && (
          <form
            className={styles.inlineForm}
            onSubmit={(e) => {
              e.preventDefault();
              void run("people", () => addCollaborator({ id, email, role: role as "editor" | "commenter" | "viewer" }), () => setEmail(""));
            }}
          >
            <Field label="Add another designer by email">{(fid) => <input id={fid} className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            <SelectField label="Access" value={role} options={ROLES} onChange={setRole} />
            <button type="submit" className="btn btn-sm" disabled={!!busy || !email}>
              Add
            </button>
          </form>
        )}
        {err("people")}
      </section>

      <section className={styles.block}>
        <h3>Comments</h3>
        <ul className={styles.comments}>
          {data.comments.map((c) => (
            <li key={c.id} data-resolved={c.resolved || undefined}>
              <p>
                <b>{c.author}</b> <small>{day(c.createdAt)}</small>
              </p>
              <p>{c.text}</p>
              {!c.resolved && me !== "viewer" && (
                <button type="button" className="btn btn-xs" disabled={!!busy} onClick={() => run("comment", () => resolveComment({ id, commentId: c.id }))}>
                  Resolve
                </button>
              )}
            </li>
          ))}
        </ul>
        {me !== "viewer" && (
          <form
            className={styles.inlineForm}
            onSubmit={(e) => {
              e.preventDefault();
              void run("comment", () => addComment({ id, text: comment }), () => setComment(""));
            }}
          >
            <TextField label="Add a comment" rows={2} max={1000} value={comment} onChange={setComment} />
            <button type="submit" className="btn btn-sm" disabled={!!busy || !comment.trim()}>
              Comment
            </button>
          </form>
        )}
        {err("comment")}
      </section>
    </>
  );
}
