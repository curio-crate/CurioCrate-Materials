import type { Metadata } from "next";
import { and, asc, desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import Link from "next/link";
import { TeacherCurie, type Turn } from "@/components/curie/TeacherCurie";
import { db } from "@/db";
import { curieTeacherMessages, curieTeacherThreads, teacherContext } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";
import { ownedClass } from "@/lib/classes";
import { allowance, RETENTION_DAYS } from "@/lib/curie-teacher/agent";
import { CHIPS } from "@/lib/curie-teacher/chips";
import { recentOutputs } from "@/lib/curie-teacher/tools";
import { LAST_CLASS_COOKIE } from "@/lib/teacher-ui";
import { deleteThreadAction, keepThreadAction } from "./actions";
import styles from "./curie.module.css";

export const metadata: Metadata = { title: "Curie" };

/** Curie for teachers: the chat, recent chats, and what Curie made that the teacher kept. */
export default async function CuriePage(props: PageProps<"/curie">) {
  const sp = await props.searchParams;
  const v = await requireSchool("/curie");
  const d = await db();
  const jar = await cookies();
  const wantClass = typeof sp.class === "string" ? sp.class : jar.get(LAST_CLASS_COOKIE)?.value;
  const cls = wantClass ? await ownedClass(wantClass, v.teacher.id) : null;
  const [threads, outputs, allow, [ctx]] = await Promise.all([
    d.select().from(curieTeacherThreads).where(eq(curieTeacherThreads.teacherId, v.teacher.id)).orderBy(desc(curieTeacherThreads.updatedAt)).limit(12),
    recentOutputs(v.teacher.id),
    allowance(v.teacher.id, v.org.id),
    d.select({ t: teacherContext.updatedAt }).from(teacherContext).where(eq(teacherContext.teacherId, v.teacher.id)),
  ]);
  const thread = typeof sp.thread === "string" ? threads.find((t) => t.id === sp.thread) ?? null : null;
  const turns: Turn[] = thread
    ? (await d.select().from(curieTeacherMessages).where(and(eq(curieTeacherMessages.threadId, thread.id), eq(curieTeacherMessages.teacherId, v.teacher.id))).orderBy(asc(curieTeacherMessages.createdAt))).map((m) => {
        const data = (m.data ?? {}) as Partial<Turn>;
        return { id: m.id, role: m.role === "teacher" ? "teacher" : "curie", text: m.text, cards: data.cards, outputs: data.outputs, drafts: data.drafts };
      })
    : [];
  const q = typeof sp.q === "string" ? sp.q.slice(0, 500) : null;

  return (
    <div className={styles.wrap}>
      <section className={styles.main} aria-label="Chat with Curie">
        <TeacherCurie key={thread?.id ?? "new"} initial={turns} threadId={thread?.id ?? null} chips={CHIPS.general} classId={cls?.id ?? null} page="Curie" autoAsk={thread ? null : q} left={allow.left} per={allow.full ? "today" : "this month"} />
      </section>
      <aside className={styles.side}>
        {!ctx && (
          <p className={styles.tip}>
            <Link href="/curie/teaching">Tell Curie about your teaching</Link>: your curriculum, period length, class sizes. Answers fit you better.
          </p>
        )}
        {thread && (
          <div className={styles.threadTools}>
            <form action={keepThreadAction}>
              <input type="hidden" name="thread" value={thread.id} />
              <input type="hidden" name="keep" value={thread.saved ? "0" : "1"} />
              <button className={styles.quiet} type="submit">
                {thread.saved ? "Kept · let it expire" : `Keep this chat (otherwise deleted after ${RETENTION_DAYS} days)`}
              </button>
            </form>
            <form action={deleteThreadAction}>
              <input type="hidden" name="thread" value={thread.id} />
              <button className={styles.quiet} type="submit">
                Delete chat
              </button>
            </form>
          </div>
        )}
        <h2 className={styles.h}>Recent chats</h2>
        {threads.length ? (
          <ul className={styles.list}>
            <li>
              <Link href="/curie" aria-current={!thread ? "page" : undefined}>
                + New chat
              </Link>
            </li>
            {threads.map((t) => (
              <li key={t.id}>
                <Link href={`/curie?thread=${t.id}`} aria-current={t.id === thread?.id ? "page" : undefined}>
                  {t.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>None yet.</p>
        )}
        <h2 className={styles.h}>Saved plans and handouts</h2>
        {outputs.length ? (
          <ul className={styles.list}>
            {outputs.map((o) => (
              <li key={o.id}>
                <Link href={`/curie/outputs/${o.id}`}>{o.title}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>Ask for an adapted plan or an exit ticket.</p>
        )}
        <p className={styles.muted}>
          <Link href="/curie/teaching">My teaching</Link> · Curie never sees student names. Chats are deleted after {RETENTION_DAYS} days unless you keep them.
        </p>
      </aside>
    </div>
  );
}
