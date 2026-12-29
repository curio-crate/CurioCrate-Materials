import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { teacherContext } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";
import { deleteContextAction, saveContextAction } from "../actions";
import styles from "../curie.module.css";

export const metadata: Metadata = { title: "My teaching" };

/**
 * My teaching: optional, private notes Curie reads to fit its answers to this teacher. Never shared, never used for
 * training, editable and deletable any time. Pasted curriculum is treated as data, not instructions.
 */
export default async function TeachingPage(props: PageProps<"/curie/teaching">) {
  const sp = await props.searchParams;
  const v = await requireSchool("/curie/teaching");
  const d = await db();
  const [c] = await d.select().from(teacherContext).where(eq(teacherContext.teacherId, v.teacher.id));
  return (
    <div className={styles.print} style={{ maxWidth: 820 }}>
      <p className={styles.muted}>
        <Link href="/curie">← Curie</Link>
      </p>
      <h1 className="h2">My teaching</h1>
      <p className="muted">Optional. Curie reads this to fit its answers to you. Only you and Curie see it; it&apos;s never shared or used to train AI. Change or delete it any time.</p>
      {sp.ok && (
        <p className="alert alert-success" role="status">
          Saved. Curie will use it from your next question.
        </p>
      )}
      {sp.deleted && (
        <p className="alert alert-success" role="status">
          Deleted.
        </p>
      )}
      <form action={saveContextAction} className={styles.form}>
        <div className={styles.row}>
          <label>
            Grade
            <input name="grade" className="input" defaultValue={c?.grade ?? ""} placeholder="7" maxLength={40} />
          </label>
          <label>
            Period length (min)
            <input name="periodMinutes" type="number" min={10} max={300} className="input" defaultValue={c?.periodMinutes ?? ""} placeholder="52" />
          </label>
          <label>
            Classes
            <input name="classCount" type="number" min={1} max={20} className="input" defaultValue={c?.classCount ?? ""} placeholder="4" />
          </label>
          <label>
            Students per class
            <input name="classSize" type="number" min={1} max={60} className="input" defaultValue={c?.classSize ?? ""} placeholder="30" />
          </label>
        </div>
        <label>
          Your curriculum or pacing guide (name)
          <input name="curriculumName" className="input" defaultValue={c?.curriculumName ?? ""} placeholder="OpenSciEd 7.1 Chemical Reactions" maxLength={120} />
        </label>
        <label>
          Paste it here (text from a PDF, Word doc or Google Doc)
          <textarea name="curriculum" className="textarea" rows={8} defaultValue={c?.curriculum ?? ""} maxLength={50000} placeholder="Week 1: …" />
        </label>
        <label>
          Anything else Curie should know
          <textarea name="notes" className="textarea" rows={3} defaultValue={c?.notes ?? ""} maxLength={4000} placeholder="No sink in my room. Lab days are Thursdays." />
        </label>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button className="btn btn-solid" type="submit">
            Save
          </button>
        </div>
      </form>
      {c && (
        <form action={deleteContextAction} style={{ marginTop: 16 }}>
          <button className={styles.quiet} type="submit">
            Delete everything on this page
          </button>
        </form>
      )}
    </div>
  );
}
