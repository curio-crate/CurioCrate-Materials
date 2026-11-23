import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LockedPanel } from "@/components/content/ContentBits";
import { PageHead } from "@/components/ui/PageHead";
import { getViewer } from "@/lib/auth/viewer";
import { currentStudent, isAssigned, markProgress } from "@/lib/classes";
import { getContent, getKitById } from "@/lib/content";
import { features } from "@/lib/features";
import { gateContent } from "@/lib/guard";
import { labBySlug } from "@/lib/labs";
import { currentLearner } from "@/lib/students";
import { LabRunner } from "./LabRunner";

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
  // Curie.AI only where it really works: a class whose teacher turned it on, with this lab switched on.
  const curie = item ? { available: features.curie && !!st?.c.curieEnabled && assigned, lessonSlug: item.slug, lessonTitle: item.title } : null;
  return (
    <>
      <div className="container-wide" data-cap={kit?.kit.accent}>
        <PageHead eyebrow="Online lab" size="h1" title={lab.title} lead={lab.intro} />
      </div>
      <div className="container-wide">{gate.ok ? <LabRunner slug={lab.slug} mode={mode} curie={curie} /> : <LockedPanel reason={gate.reason === "sign_in" ? "sign_in" : "needs_kit"} next={`/labs/${slug}`} tier="free" />}</div>
    </>
  );
}
