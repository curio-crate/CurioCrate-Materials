import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/Feedback";
import { PageHead } from "@/components/ui/PageHead";
import { requireTeacher } from "@/lib/auth/viewer";
import { db } from "@/db";
import { designerFor } from "@/lib/lab-studio/designers";
import { listProjects } from "@/lib/lab-studio/projects";
import type { Certification } from "@/lib/lab-studio/rules";
import { submissionsFor } from "@/lib/lab-studio/submissions";
import { TEMPLATES } from "@/lib/lab-studio/template-source";
import { CertificationCard } from "./CertificationCard";
import { LabCardItem, NewLab } from "./LabList";
import { NoAccess } from "./NoAccess";
import styles from "./playground.module.css";

export const metadata: Metadata = { title: "Playground" };

/** A designer's home: start a lab, their labs, labs shared with them, and where they stand on certification. */
export default async function PlaygroundPage() {
  const v = await requireTeacher("/playground");
  const designer = await designerFor(v.teacher.id);
  if (!designer?.canDesign) return <NoAccess />;
  const [labs, certifications] = await Promise.all([listProjects(v.teacher.id), submissionsFor(await db(), { teacherId: v.teacher.id, kind: "certification" })]);
  const mine = labs.filter((l) => l.role === "owner" && !l.archived);
  const shared = labs.filter((l) => l.role !== "owner");
  const archived = labs.filter((l) => l.role === "owner" && l.archived);

  return (
    <div className="container-wide">
      <PageHead eyebrow="Playground" size="h1" title="Design a lab" lead="Build a chemistry lab, run it, and send it to us when it's ready. Only you and the people you share with can see it." />
      <div className={styles.layout}>
        <div className={styles.main}>
          <NewLab templates={TEMPLATES} open={!mine.length} />

          <section aria-labelledby="mine-h">
            <h2 id="mine-h" className="h2">
              My labs
            </h2>
            {mine.length ? (
              <ul className={styles.grid}>
                {mine.map((l) => (
                  <LabCardItem key={l.id} lab={l} />
                ))}
              </ul>
            ) : (
              <EmptyState title="No labs yet.">Start with a blank bench or a template above. Your work saves by itself.</EmptyState>
            )}
          </section>

          {shared.length > 0 && (
            <section aria-labelledby="shared-h">
              <h2 id="shared-h" className="h2">
                Shared with me
              </h2>
              <ul className={styles.grid}>
                {shared.map((l) => (
                  <LabCardItem key={l.id} lab={l} />
                ))}
              </ul>
            </section>
          )}

          {archived.length > 0 && (
            <details className={styles.archived}>
              <summary>Archived labs ({archived.length})</summary>
              <ul className={styles.grid}>
                {archived.map((l) => (
                  <LabCardItem key={l.id} lab={l} />
                ))}
              </ul>
            </details>
          )}
        </div>
        <CertificationCard certification={designer.certification as Certification} note={designer.certificationNote} submissions={certifications} hasLab={mine.length > 0} />
      </div>
    </div>
  );
}
