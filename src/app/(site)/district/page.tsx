import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { PageHead } from "@/components/ui/PageHead";
import { requireTeacher } from "@/lib/auth/viewer";
import { districtReport } from "@/lib/district";
import styles from "./district.module.css";

export const metadata: Metadata = { title: "District dashboard" };

function MetricCell({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className={styles.metric}>
      <span className={styles.metricVal}>{value.toLocaleString("en-US")}</span>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

export default async function DistrictPage() {
  const v = await requireTeacher("/district");
  if (!v.isDistrictAdmin || !v.district) redirect("/dashboard");
  const { schools, totals } = await districtReport(v.district.id);

  const kpis: readonly [string, number][] = [
    ["Schools", schools.length],
    ["Teachers", totals.teachers],
    ["Student devices", totals.students],
    ["Video minutes", totals.minutes],
    ["Lessons opened", totals.views],
  ];

  const maxStudents = Math.max(0, ...schools.map((r) => r.students));
  const maxMinutes = Math.max(0, ...schools.map((r) => r.minutes));
  const maxViews = Math.max(0, ...schools.map((r) => r.views));
  const maxCurie = Math.max(0, ...schools.map((r) => r.curie));

  return (
    <div className="container-wide">
      <PageHead
        eyebrow="District dashboard"
        size="h1"
        title={v.district.name}
        lead="Usage across your schools. Student numbers count anonymous class-code devices; no student is identified."
      />
      <dl className={styles.stats}>
        {kpis.map(([label, n], i) => (
          <div key={label} className={`${styles.stat} reveal`} style={{ "--stagger": i } as CSSProperties}>
            <dt>{label}</dt>
            <dd>
              <AnimatedNumber value={n} animateOnMount />
            </dd>
          </div>
        ))}
      </dl>
      <div className={`table-wrap reveal ${styles.tableSection}`}>
        <table className="table">
          <caption className="sr-only">Usage by school</caption>
          <thead>
            <tr>
              <th scope="col">School</th>
              <th scope="col">Kits</th>
              <th scope="col">Teachers</th>
              <th scope="col">Student devices</th>
              <th scope="col">Video minutes</th>
              <th scope="col">Lessons opened</th>
              <th scope="col">Curie.AI messages</th>
            </tr>
          </thead>
          <tbody>
            {schools.map((r) => (
              <tr key={r.school.id}>
                <th scope="row" className={styles.schoolName}>
                  {r.school.name}
                </th>
                <td className={styles.kitsCell}>{r.kits.join(", ") || "—"}</td>
                <td className={styles.numCell}>{r.teachers.toLocaleString("en-US")}</td>
                <td>
                  <MetricCell value={r.students} max={maxStudents} />
                </td>
                <td>
                  <MetricCell value={r.minutes} max={maxMinutes} />
                </td>
                <td>
                  <MetricCell value={r.views} max={maxViews} />
                </td>
                <td>
                  <MetricCell value={r.curie} max={maxCurie} />
                </td>
              </tr>
            ))}
            {!schools.length && (
              <tr>
                <td colSpan={7} className={styles.empty}>
                  No schools are linked to this district yet. Contact support to link them.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
