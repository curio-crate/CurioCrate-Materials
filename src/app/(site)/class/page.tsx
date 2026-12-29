import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CurieChat } from "@/components/curie/CurieChat";
import { EmptyState, ProgressBar } from "@/components/ui/Feedback";
import { Icon } from "@/components/ui/Icon";
import { LessonCard, type LessonCardItem } from "@/components/ui/LessonCard";
import { assignments, currentStudent, progressFor, studentLabel } from "@/lib/classes";
import { contentHref, listKits, TYPE_LABEL, type ContentItem } from "@/lib/content";
import { features } from "@/lib/features";
import styles from "./class.module.css";
import { studentCurieAllowed } from "@/lib/separation";

export const metadata: Metadata = { title: "My class" };

/*
 * A class student's home: what to do next, as one big card, then the rest of the to-do list, then what's done.
 * Nothing to choose between and nothing to remember: the next unfinished thing is always the biggest thing on the page.
 */
export default async function StudentClass(props: PageProps<"/class">) {
  const st = await currentStudent();
  if (!st) redirect("/join");
  const sp = await props.searchParams;
  const [list, kits, prog] = await Promise.all([assignments(st.c.id), listKits(), progressFor(st.s.id)]);
  const kitOf = new Map(kits.map((k) => [k.id, k]));
  const items = list.map((a) => a.item).filter((i) => !i.parentId);
  const card = (i: ContentItem): LessonCardItem => {
    const kit = i.kitId ? kitOf.get(i.kitId) : undefined;
    return { title: i.title, summary: i.summary, type: i.type, typeLabel: TYPE_LABEL[i.type], minutes: i.minutes, kitName: kit?.shortName, cap: kit?.accent, href: contentHref(i) };
  };
  const todo = items.filter((i) => prog.get(i.id) !== "done");
  const done = items.filter((i) => prog.get(i.id) === "done");
  const [upNext, ...rest] = todo;
  const name = studentLabel(st.s, st.c);

  return (
    <div className="container">
      <header className={styles.head}>
        <p className="eyebrow">{st.c.name} · {st.teacher.name}</p>
        <h1 className="h1">{sp.joined === "1" ? `You're in, ${name}!` : `Hi, ${name}.`}</h1>
        {items.length > 0 && <ProgressBar done={done.length} total={items.length} />}
      </header>

      {!items.length ? (
        <EmptyState title="Nothing to do yet.">When your teacher switches a lesson or lab on, it shows up here.</EmptyState>
      ) : upNext ? (
        <section aria-labelledby="next-h" className={styles.next}>
          <h2 id="next-h" className={styles.label}>
            Up next
          </h2>
          <LessonCard item={card(upNext)} state={prog.get(upNext.id) === "opened" ? "opened" : "open"} size="big" cta={prog.get(upNext.id) === "opened" ? "Keep going" : "Start"} />
        </section>
      ) : (
        <div className={styles.allDone} role="status">
          <span className={styles.allDoneMark} aria-hidden="true">
            <Icon name="check" size={24} />
          </span>
          <div>
            <strong>All done!</strong>
            <span>You finished everything your teacher switched on. Nice work.</span>
          </div>
        </div>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="todo-h" className={styles.section}>
          <h2 id="todo-h" className={styles.label}>
            Then
          </h2>
          <ul className={styles.list}>
            {rest.map((i, idx) => (
              <li key={i.id} className="sx-item-in" style={{ "--i": idx } as React.CSSProperties}>
                <LessonCard item={card(i)} state={prog.get(i.id) === "opened" ? "opened" : "open"} cta="Open" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section aria-labelledby="done-h" className={styles.section}>
          <h2 id="done-h" className={styles.label}>
            Done
          </h2>
          <ul className={styles.list}>
            {done.map((i, idx) => (
              <li key={i.id} className="sx-item-in" style={{ "--i": idx } as React.CSSProperties}>
                <LessonCard item={card(i)} state="done" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {features.curie && st.c.curieEnabled && (await studentCurieAllowed(st.c.orgId)) && (
        <section className={styles.section} aria-labelledby="curie-h">
          <h2 id="curie-h" className={styles.label}>
            Ask Curie
          </h2>
          <CurieChat lessons={items.filter((i) => i.type !== "pdf").map((i) => ({ slug: i.slug, title: i.title }))} />
        </section>
      )}
    </div>
  );
}
