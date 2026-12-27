import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHead } from "@/components/ui/PageHead";
import { getViewer } from "@/lib/auth/viewer";
import { currentStudent, isAssigned, markProgress } from "@/lib/classes";
import { getContent, getKitById } from "@/lib/content";
import { features } from "@/lib/features";
import { gateContent } from "@/lib/guard";
import { labBySlug } from "@/lib/labs";
import { currentLearner } from "@/lib/students";
import { LabRunner } from "@/components/labs/LabRunner";
import { ChemLab } from "@/components/labs/ChemLab";
import chem from "@/components/labs/chem-lab.module.css";
import { CHEM_KIT, CHEM_LABS, chemLabBySlug } from "@/content/chem-labs";
import { labAccess } from "@/lib/chem-lab-access";
import { studentCurieAllowed } from "@/lib/separation";

export async function generateMetadata(props: PageProps<"/labs/[slug]">): Promise<Metadata> {
  const lab = labBySlug((await props.params).slug);
  return { title: lab?.title ?? "Lab" };
}

export default async function LabPage(props: PageProps<"/labs/[slug]">) {
  const { slug } = await props.params;
  const lab = labBySlug(slug);
  if (!lab) notFound();
  const [gate, item, st, teacher, learner] = await Promise.all([gateContent(lab.contentSlug), getContent(lab.contentSlug), currentStudent(), getViewer(), currentLearner()]);
  const kit = item?.kitId ? await getKitById(item.kitId) : null;
  const assigned = !!(st && item && (await isAssigned(st.c.id, [item.id])));
  // A class student opening an assigned lab counts as "opened" on their teacher's results grid.
  if (st && item && assigned) await markProgress(st.s.id, st.c.id, item.id, false);
  const mode = st ? "class" : teacher ? "teacher" : learner ? "learner" : "demo";
  const chemLab = chemLabBySlug(slug);
  if (chemLab) {
    const access = await labAccess(slug);
    const homeHref = st ? "/class" : teacher ? `/library?kit=${CHEM_KIT}` : learner ? "/student" : `/?kit=${CHEM_KIT}#kits`;
    return (
      <div className="container-wide" data-cap={kit?.kit.accent}>
        {access.ok ? (
          // The lab shows its own title, so the page adds one only for screen readers and gives the lab the whole window.
          <>
            <h1 className="sr-only">{chemLab.title}</h1>
            <ChemLab key={slug} slug={slug} title={chemLab.title} homeHref={homeHref} save={mode === "teacher" || (mode === "class" && assigned)} />
          </>
        ) : access.status === 404 ? (
          notFound()
        ) : (
          <>
            <PageHead eyebrow={`Online lab ${chemLab.number} of ${CHEM_LABS.length}`} size="h1" title={chemLab.title} lead={chemLab.blurb} />
            <div className={`alert alert-warning ${chem.locked}`} role="status">
              <span>
                <b>This lab is locked.</b> {st ? "Ask your teacher to switch it on for your class." : learner ? "Your teacher can open it for your class." : "It opens with the chemistry kit or a plan."}
              </span>
              <span className={chem.lockedActions}>
                <Link href={`/labs/${CHEM_LABS[0].slug}`} className="btn btn-solid btn-sm">
                  Try the free lab
                </Link>
                {!st && !learner && (
                  <Link href="/plans" className="btn btn-sm">
                    See plans
                  </Link>
                )}
              </span>
            </div>
          </>
        )}
      </div>
    );
  }
  // Curie.AI only where it really works: a class whose teacher turned it on, with this lab switched on.
  // Class students see the unit's screen (the answer) only once their teacher switches on that lesson for the class.
  const key = st && slug === "luminol-limit" ? await getContent("luminol-unit-screen") : null;
  const revealLocked = !!(st && key && !(await isAssigned(st.c.id, [key.id])));
  const curie = item ? { available: features.curie && !!st?.c.curieEnabled && assigned && (await studentCurieAllowed(st!.c.orgId)), lessonSlug: item.slug, lessonTitle: item.title } : null;
  return (
    <>
      <div className="container-wide" data-cap={kit?.kit.accent}>
        <PageHead eyebrow="Online lab" size="h1" title={lab.title} lead={lab.intro} />
      </div>
      <div className="container-wide">
        {gate.ok ? (
          <LabRunner slug={lab.slug} mode={mode} curie={curie} revealLocked={revealLocked} />
        ) : (
          // No kit yet: the short demo, with the way to the full lab right above it.
          <>
            <div className="alert alert-warning" role="status" style={{ marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
              <span>
                <b>This is the demo.</b> The full case unlocks when you activate the kit.
              </span>
              <span style={{ display: "flex", gap: 8 }}>
                <Link href={teacher ? "/redeem" : `/signin?as=teacher&next=${encodeURIComponent("/redeem")}`} className="btn btn-solid btn-sm">
                  Activate a kit
                </Link>
                <Link href={`/?kit=${kit?.kit.slug ?? "luminol"}#kits`} className="btn btn-sm">
                  See the kit
                </Link>
              </span>
            </div>
            <LabRunner slug={lab.slug} mode="demo" curie={null} />
          </>
        )}
      </div>
    </>
  );
}
