import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { MAX_STUDENTS_PER_CLASS } from "@/lib/class-limits";
import styles from "./classes.module.css";

/**
 * One class at a glance: name, join code, seats used and how much is assigned. Links to the class page.
 * `compact`: a single row for the dashboard's side column.
 */
export function ClassCard({ id, name, code, students, assigned, compact = false, finished }: { id: string; name: string; code: string; students: number; assigned: number; compact?: boolean; /** lessons students finished in the last 7 days */ finished?: number }) {
  const pct = Math.min(100, (students / MAX_STUDENTS_PER_CLASS) * 100);
  const full = students >= MAX_STUDENTS_PER_CLASS;
  const meter = (
    <span className={`${styles.meter} ${full ? styles.meterFull : ""}`} aria-hidden="true">
      <span style={{ width: `${pct}%` }} />
    </span>
  );
  if (compact)
    return (
      <Link href={`/classes/${id}`} className={styles.classRow}>
        <span className={styles.classRowMain}>
          <span className={styles.className}>{name}</span>
          <span className={styles.classRowMeta}>
            {students} of {MAX_STUDENTS_PER_CLASS} students, {assigned} assigned
          </span>
          {meter}
        </span>
        <code className="sx-ticket sx-ticket-sm">
          <span className="sr-only">Class code </span>
          {code}
        </code>
      </Link>
    );
  // A short badge from the class name: "Period 3 Science" → "P3", "Biology" → "BI".
  const words = name.trim().split(/\s+/);
  const num = name.match(/\d+/)?.[0];
  const badge = (num ? `${words[0][0]}${num}` : words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase().slice(0, 3);
  const note = finished === undefined ? null : !students ? { text: "Show students the code", tone: "todo" } : !assigned ? { text: "Nothing switched on yet", tone: "todo" } : finished ? { text: `${finished} finished this week`, tone: "good" } : { text: "Nothing finished this week", tone: "quiet" };
  return (
    <Link href={`/classes/${id}`} className={`card card-link ${styles.classCard}`}>
      <span className={styles.classTop}>
        <span className={styles.classBadge} aria-hidden="true">
          {badge}
        </span>
        <span className={styles.className}>{name}</span>
        <Icon name="arrow" size={16} />
      </span>
      <code className={`sx-ticket sx-ticket-sm ${styles.classCode}`}>
        <span className="sr-only">Class code </span>
        {code}
      </code>
      <span className={styles.seats}>
        <span>
          <Icon name="users" size={14} /> <strong>{students}</strong>/{MAX_STUDENTS_PER_CLASS} students
        </span>
        <span>
          <Icon name="unlock" size={14} /> <strong>{assigned}</strong> on
        </span>
      </span>
      {meter}
      {note && (
        <span className={styles.classNote} data-tone={note.tone}>
          {note.text}
        </span>
      )}
    </Link>
  );
}
