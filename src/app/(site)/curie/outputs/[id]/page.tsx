import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LessonBlocks } from "@/components/content/LessonBlocks";
import { db } from "@/db";
import { curieTeacherOutputs } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";
import { deleteOutputAction } from "../../actions";
import { PrintButton } from "./PrintButton";
import styles from "../../curie.module.css";

export const metadata: Metadata = { title: "From Curie" };

/** A plan or handout Curie made and the teacher kept: printable, theirs alone. */
export default async function OutputPage(props: PageProps<"/curie/outputs/[id]">) {
  const { id } = await props.params;
  const v = await requireSchool("/curie");
  const d = await db();
  const [o] = /^[0-9a-f-]{36}$/i.test(id) ? await d.select().from(curieTeacherOutputs).where(and(eq(curieTeacherOutputs.id, id), eq(curieTeacherOutputs.teacherId, v.teacher.id))) : [];
  if (!o) notFound();
  return (
    <div className={styles.print}>
      <p className={`${styles.muted} ${styles.noPrint}`}>
        <Link href="/curie">← Curie</Link> · {o.kind === "plan" ? "Draft plan" : "Handout"} · made by Curie, check before using
      </p>
      <h1 className="h2">{o.title}</h1>
      <LessonBlocks blocks={o.body} />
      <div className={styles.noPrint} style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 20 }}>
        <PrintButton />
        <form action={deleteOutputAction}>
          <input type="hidden" name="id" value={o.id} />
          <button className={styles.quiet} type="submit">
            Delete
          </button>
        </form>
      </div>
    </div>
  );
}
