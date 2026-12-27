"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import type { LabCard } from "@/lib/lab-studio/projects";
import type { TemplateInfo } from "@/lib/lab-studio/template-source";
import { archiveLab, createLab, duplicateLab, restoreLab } from "./actions";
import styles from "./playground.module.css";

const FAILED = "We couldn't reach Curiocrate. Check your connection and try again.";
const ROLE = { owner: "", editor: "You can edit", commenter: "You can comment", viewer: "You can view" };

/** Start from a blank bench or a template. */
export function NewLab({ templates, open }: { templates: TemplateInfo[]; open: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(open);
  const make = (templateId?: string) => {
    setError(null);
    setPicked(templateId ?? "blank");
    start(async () => {
      try {
        const r = await createLab({ templateId });
        if (r.ok) router.push(`/playground/${r.id}`);
        else setError(r.error);
      } catch {
        setError(FAILED);
      }
    });
  };
  return (
    <section className={styles.start} aria-labelledby="new-h">
      <h2 id="new-h" className="h2">
        Start a lab
      </h2>
      <div className={styles.startRow}>
        <button type="button" className="btn btn-solid" disabled={busy} aria-busy={(busy && picked === "blank") || undefined} onClick={() => make()}>
          <Icon name="plus" size={16} /> {busy && picked === "blank" ? "Opening…" : "Blank lab"}
        </button>
        {templates.length > 0 && !open && (
          <button type="button" className="btn" aria-expanded={all} aria-controls="templates" onClick={() => setAll(!all)}>
            {all ? "Hide templates" : "Start from a template"}
          </button>
        )}
      </div>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
      {templates.length > 0 && all && (
        <ul id="templates" className={styles.templates}>
          {templates.map((t) => (
            <li key={t.id}>
              <button type="button" disabled={busy} aria-busy={(busy && picked === t.id) || undefined} onClick={() => make(t.id)}>
                <strong>{t.title}</strong>
                <span>{busy && picked === t.id ? "Opening…" : t.summary}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function status(l: LabCard) {
  if (l.submission?.status === "submitted") return { cls: "badge-kit", text: l.submission.kind === "publish" ? "Waiting to be published" : "In certification review" };
  if (l.submission?.status === "changes_requested") return { cls: "badge-danger", text: "Changes requested" };
  if (l.live) return { cls: "badge-free", text: "Live" };
  if (l.submission?.status === "rejected") return { cls: "badge-danger", text: "Not approved" };
  return { cls: "badge-plain", text: "Draft" };
}

export function LabCardItem({ lab }: { lab: LabCard }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (work: () => Promise<{ ok: true } | { ok: false; error: string }>, done: () => void) => {
    setError(null);
    start(async () => {
      try {
        const r = await work();
        if (!r.ok) return setError(r.error);
        done();
        router.refresh();
      } catch {
        setError(FAILED);
      }
    });
  };
  const s = status(lab);
  const archive = () => run(() => archiveLab({ id: lab.id }), () => toast("Lab archived", () => run(() => restoreLab({ id: lab.id }), () => {})));
  return (
    <li className={`card ${styles.lab}`} aria-busy={busy || undefined}>
      <div className={styles.labTop}>
        {lab.role === "owner" ? <span className={`badge ${s.cls}`}>{s.text}</span> : <span className="badge badge-plain">{ROLE[lab.role]}</span>}
        <span className="hint">{new Date(lab.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
      </div>
      <h3 className={styles.labTitle}>{lab.archived ? lab.title : <Link href={`/playground/${lab.id}`}>{lab.title}</Link>}</h3>
      {lab.role !== "owner" && <p className="hint">By {lab.owner}</p>}
      <div className={styles.labActions}>
        {lab.archived ? (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(() => restoreLab({ id: lab.id }), () => toast("Lab restored"))}>
            Restore<span className="sr-only"> {lab.title}</span>
          </button>
        ) : (
          <>
            {(lab.role === "owner" || lab.role === "editor") && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(() => duplicateLab({ id: lab.id }), () => toast("Copy added to My labs"))}>
                Duplicate<span className="sr-only"> {lab.title}</span>
              </button>
            )}
            {lab.role === "owner" && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={archive}>
                Archive<span className="sr-only"> {lab.title}</span>
              </button>
            )}
            {lab.live && (
              <Link href={`/labs/${lab.live.slug}`} className="text-link">
                See it live<span className="sr-only">: {lab.title}</span>
              </Link>
            )}
          </>
        )}
      </div>
      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
