import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LockedPanel, NgssTags } from "@/components/content/ContentBits";
import { InteractiveFrame } from "@/components/content/InteractiveFrame";
import { LessonBlocks, slugify } from "@/components/content/LessonBlocks";
import { Icon } from "@/components/ui/Icon";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { checkAccess } from "@/lib/access";
import { getViewer } from "@/lib/auth/viewer";
import { childrenOf, contentHref, getContent, getContentById, getKitById, kitContent, TYPE_LABEL, type ContentItem } from "@/lib/content";
import { gateContent, learnerMayOpen } from "@/lib/guard";
import { principalFor } from "@/lib/principal";
import { recordView } from "@/lib/views";
import { assignments, classesFor, currentStudent, isAssigned, markProgress, progressFor } from "@/lib/classes";
import { currentLearner } from "@/lib/students";
import { features } from "@/lib/features";
import { fileLabel } from "@/lib/files";
import { isTeacherOnly, MATERIAL, asMaterialKind } from "@/lib/materials";
import { packageUrl } from "@/lib/packages";
import { LessonExtras } from "./LessonExtras";
import { slidesFor, TeacherLesson } from "./TeacherLesson";
import { Presenter } from "./Presenter";
import { teacherV2 } from "@/lib/teacher-ui";
import { markDoneAction, undoDoneAction } from "./progress-actions";
import { LessonToc, type TocItem } from "./LessonToc";
import styles from "./lesson-page.module.css";
import { CurieForTeachers } from "@/components/curie/CurieForTeachers";

export async function generateMetadata(props: PageProps<"/lessons/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const c = await getContent(slug);
  return c ? { title: c.title, description: c.summary } : { title: "Lesson not found" };
}

export default async function LessonPage(props: PageProps<"/lessons/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const item = await getContent(slug);
  if (!item) notFound();
  if (item.parentId) {
    // Attached resources open inside their lesson.
    const parent = await getContentById(item.parentId);
    if (parent) redirect(`/lessons/${parent.slug}#${item.slug}`);
  }
  if (item.type === "lab" && item.labSlug) redirect(`/labs/${item.labSlug}`);

  const [gate, kitInfo, viewer, learner, classStudent] = await Promise.all([gateContent(slug), item.kitId ? getKitById(item.kitId) : null, getViewer(), currentLearner(), currentStudent()]);
  const kit = kitInfo?.kit ?? null;
  const siblings = kit ? (await kitContent(kit.id)).filter((c) => !c.parentId && c.type === item.type) : [];
  const idx = siblings.findIndex((c) => c.id === item.id);
  const prev = idx > 0 ? siblings[idx - 1] : null;
  const next = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;

  const header = (
    <header className={styles.head}>
      <nav aria-label="Breadcrumb" className={styles.crumbs}>
        {viewer ? <Link href="/dashboard">Home</Link> : learner ? <Link href="/student">My learning</Link> : classStudent ? <Link href="/class">My class</Link> : <Link href="/">Home</Link>}
        <Icon name="chevron" size={14} />
        {kit && viewer ? (
          <Link href={`/kits/${kit.slug}`} className={styles.crumbKit}>
            <span className="sx-dot" aria-hidden="true" /> {kit.shortName}
          </Link>
        ) : kit ? (
          <span className={styles.crumbKit}>
            <span className="sx-dot" aria-hidden="true" /> {kit.shortName}
          </span>
        ) : (
          <Link href="/training">Training</Link>
        )}
        <Icon name="chevron" size={14} />
        <span aria-current="page">{item.section ?? TYPE_LABEL[item.type]}</span>
      </nav>
      <p className={styles.kicker}>
        <span className={styles.kickerKit}>{kit ? kit.name : "Professional learning"}</span>
        <span>
          {TYPE_LABEL[item.type]}
          {item.section ? ` ${item.section}` : ""}
        </span>
        {item.minutes && (
          <span className={styles.metaItem}>
            <Icon name="clock" size={14} /> {item.minutes} minutes
          </span>
        )}
      </p>
      <h1 className={`h1 ${styles.title}`}>{item.title}</h1>
      <p className="lead">{item.summary}</p>
      {!!item.ngss.length && (
        <div className={styles.meta}>
          <NgssTags codes={item.ngss} />
        </div>
      )}
    </header>
  );

  if (!gate.ok) {
    if (gate.status === 404) notFound();
    return (
      <div className="container" data-cap={kit?.accent}>
      <CurieForTeachers />
        {header}
        <LockedPanel reason={gate.reason as "sign_in" | "needs_kit" | "needs_subscription" | "not_assigned" | "student_locked"} kitSlug={kit?.slug} kitName={kit?.name} next={`/lessons/${slug}`} tier={item.requiredTier} />
      </div>
    );
  }

  if (viewer) await recordView(viewer.teacher.id, viewer.org?.id ?? null, item.id);
  // Teachers on the new view get the teaching page: Present, then Teach · Prep · Answers (docs/TEACHER_AUDIT.md).
  if (viewer && kit && item.type === "instructions" && (await teacherV2(viewer))) return <TeacherLesson item={item} kit={kit} v={viewer} sp={sp} />;
  // A class student opening a lesson that's switched on for their class: it counts as started on the teacher's
  // results, and the end of the page offers "Mark as done" and the next lesson in their class.
  let finish: { done: boolean; next: ContentItem | null; justDone: boolean } | null = null;
  if (classStudent && !viewer && (await isAssigned(classStudent.c.id, [item.id]))) {
    await markProgress(classStudent.s.id, classStudent.c.id, item.id, false);
    const [prog, list] = await Promise.all([progressFor(classStudent.s.id), assignments(classStudent.c.id)]);
    const next = list.map((a) => a.item).find((i) => !i.parentId && i.id !== item.id && prog.get(i.id) !== "done") ?? null;
    finish = { done: prog.get(item.id) === "done", next, justDone: sp.done === "1" };
  }
  const children = await childrenOf(item.id);
  const principal = principalFor(viewer);
  // Materials still uploading (or that failed) never show; teacher-only materials never show to students.
  const visible = children.filter((c) => c.mediaStatus !== "uploading" && c.mediaStatus !== "failed" && (viewer || gate.decision.via === "staff" || !isTeacherOnly(c.materialKind)));
  // Teachers: the access rule. Free student accounts: free student material only. Class students: the assignment covers it.
  const viaLearner = !viewer && !!gate.who.learnerId;
  const childAccess = (await Promise.all(visible.map(async (c) => ({ c, ok: viewer ? (await checkAccess(principal, c)).allowed : viaLearner ? learnerMayOpen(c) : true })))).filter((x) => x.ok || !viaLearner);
  const kindOf = (c: ContentItem) => asMaterialKind(c.materialKind);
  const videos = childAccess.filter((x) => x.c.type === "video" && kindOf(x.c) !== "training_video");
  const training = childAccess.filter((x) => kindOf(x.c) === "training_video");
  const manuals = childAccess.filter((x) => x.c.type !== "video" && (kindOf(x.c) === "manual" || kindOf(x.c) === "teacher_manual"));
  const pdfs = childAccess.filter((x) => x.c.type === "pdf" && !["training_video", "manual", "teacher_manual"].includes(kindOf(x.c) ?? ""));
  const interactiveSrc = item.type === "interactive" ? await packageUrl(item) : null;
  const headings = item.body.filter((b) => b.type === "h").map((b) => (b as { text: string }).text);
  const toc: TocItem[] = [
    ...videos.map(({ c }) => ({ id: c.slug, label: c.title, icon: "video" })),
    ...headings.map((h) => ({ id: slugify(h), label: h })),
    ...(training.length ? [{ id: "training", label: "Teacher training", icon: "training" }] : []),
    ...(manuals.length ? [{ id: "manuals", label: "Manuals", icon: "manual" }] : []),
    ...(pdfs.length ? [{ id: "handouts", label: "Handouts", icon: "pdf" }] : []),
  ];

  return (
    <div className="container" data-cap={kit?.accent}>
      <div className={styles.readProgress} aria-hidden="true" />
      <CurieForTeachers />
      {header}
      <div className={styles.layout}>
        <article className={styles.article} aria-label={item.title}>
          {videos.map(({ c, ok }) => (
            <section key={c.id} id={c.slug} className={styles.resource} aria-labelledby={`${c.slug}-t`}>
              <h2 id={`${c.slug}-t`} className={`h4 ${styles.resTitle}`}>
                <Icon name="video" size={18} /> {kindOf(c) === "demo" ? `Demo: ${c.title}` : c.title}
              </h2>
              {ok ? <VideoPlayer slug={c.slug} title={c.title} cues={c.captions ?? []} /> : <LockedInline item={c} />}
            </section>
          ))}
          {item.type === "interactive" &&
            (interactiveSrc ? <InteractiveFrame src={interactiveSrc} title={item.title} /> : <p className="alert alert-warning">This interactive lesson hasn&apos;t been uploaded yet.</p>)}
          <LessonBlocks blocks={viewer || gate.decision.via === "staff" ? item.body : item.body.filter((b) => !(b.type === "callout" && b.tone === "teacher"))} />
          {(item.type === "pdf" || item.type === "manual") && item.fileKey && <DownloadCard item={item} />}
          {!!training.length && (
            <section className={styles.resource} aria-labelledby="training">
              <h2 id="training" className="h3">
                Teacher training
              </h2>
              <p className="hint">Only teachers see this section.</p>
              {training.map(({ c, ok }) =>
                !ok ? (
                  <LockedInline key={c.id} item={c} />
                ) : c.type === "video" ? (
                  <div key={c.id} id={c.slug} className={styles.resource}>
                    <h3 className={`h4 ${styles.resTitle}`}>
                      <Icon name="training" size={18} /> {c.title}
                    </h3>
                    <VideoPlayer slug={c.slug} title={c.title} cues={c.captions ?? []} />
                  </div>
                ) : (
                  <div key={c.id} className={styles.downloads}>
                    <DownloadCard item={c} />
                  </div>
                ),
              )}
            </section>
          )}
          {!!manuals.length && (
            <section className={styles.resource} aria-labelledby="manuals">
              <h2 id="manuals" className="h3">
                Manuals
              </h2>
              <div className={styles.downloads}>{manuals.map(({ c, ok }) => (ok ? <DownloadCard key={c.id} item={c} tag={MATERIAL[kindOf(c) ?? "manual"].label} /> : <LockedInline key={c.id} item={c} />))}</div>
            </section>
          )}
          {!!pdfs.length && (
            <section className={styles.resource} aria-labelledby="handouts">
              <h2 id="handouts" className="h3">
                Handouts
              </h2>
              <div className={styles.downloads}>{pdfs.map(({ c, ok }) => (ok ? <DownloadCard key={c.id} item={c} /> : <LockedInline key={c.id} item={c} />))}</div>
            </section>
          )}
          {finish ? (
            <section className={styles.finish} id="finish" aria-labelledby="finish-h" data-done={finish.done || undefined} data-just-done={finish.justDone ? "true" : undefined}>
              {finish.done ? (
                <>
                  <span className={styles.finishMark} aria-hidden="true">
                    <Icon name="check" size={26} />
                  </span>
                  <div className={styles.finishText}>
                    <h2 id="finish-h" className="h3">
                      {finish.justDone ? "Nice work. That one's done." : "You finished this one."}
                    </h2>
                    <form action={undoDoneAction}>
                      <input type="hidden" name="contentId" value={item.id} />
                      <button className="text-link">Not finished? Undo</button>
                    </form>
                  </div>
                  {finish.next ? (
                    <Link href={contentHref(finish.next)} className="btn btn-solid btn-lg">
                      Next: {finish.next.title} <Icon name="arrow" size={16} />
                    </Link>
                  ) : (
                    <Link href="/class" className="btn btn-solid btn-lg">
                      Back to my class <Icon name="arrow" size={16} />
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <div className={styles.finishText}>
                    <h2 id="finish-h" className="h3">
                      Finished this lesson?
                    </h2>
                    <p className="muted">Mark it done so your teacher knows. You can undo it.</p>
                  </div>
                  <form action={markDoneAction}>
                    <input type="hidden" name="contentId" value={item.id} />
                    <button className="btn btn-solid btn-lg">
                      <Icon name="check" size={18} /> Mark as done
                    </button>
                  </form>
                </>
              )}
            </section>
          ) : (
          <nav className={styles.pager} aria-label={`More ${TYPE_LABEL[item.type].toLowerCase()}s`}>
            {prev ? (
              <Link href={`/lessons/${prev.slug}`} className={styles.pagerLink}>
                <span className={styles.pagerDir}>
                  <Icon name="back" size={14} /> Previous
                </span>
                <span>{prev.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`/lessons/${next.slug}`} className={`${styles.pagerLink} ${styles.pagerNext}`}>
                <span className={styles.pagerDir}>
                  Next <Icon name="arrow" size={14} />
                </span>
                <span>{next.title}</span>
              </Link>
            )}
          </nav>
          )}
        </article>

        <aside className={styles.aside} aria-label="Lesson tools">
          {viewer && item.type === "instructions" && item.body.length > 0 && (
            <div className={styles.present}>
              <Presenter slides={slidesFor(item)} title={item.title} />
              <span className="hint">Full screen for the projector: steps, questions and safety.</span>
            </div>
          )}
          {viewer && (
            <LessonExtras
              slug={item.slug}
              contentId={item.id}
              title={item.title}
              lms={features.lms}
              classes={features.classes ? await Promise.all((await classesFor(viewer.teacher.id)).map(async ({ c }) => ({ id: c.id, name: c.name, assigned: await isAssigned(c.id, [item.id]) }))) : undefined}
            />
          )}
          <LessonToc items={toc} />
        </aside>
      </div>
    </div>
  );
}

function DownloadCard({ item, tag }: { item: ContentItem; tag?: string }) {
  return (
    <a href={`/api/files/${item.slug}`} className={styles.download} id={item.slug} data-testid="pdf-download" download>
      <span className={styles.downloadIcon} aria-hidden="true">
        <Icon name="pdf" size={22} />
      </span>
      <span className={styles.downloadBody}>
        <span className={styles.downloadTitle}>{item.title}</span>
        {tag && tag !== item.title && <span className={styles.downloadTag}>{tag}</span>}
        <span className="hint">{item.summary}</span>
      </span>
      <span className={styles.downloadAction}>
        <Icon name="download" size={18} /> {fileLabel(item.fileName)}
      </span>
    </a>
  );
}

function LockedInline({ item }: { item: ContentItem }) {
  return (
    <div className={styles.lockedInline} id={item.slug}>
      <Icon name="lock" size={18} />
      <span>
        <strong>{item.title}</strong> is part of the {item.requiredTier === "subscription" ? "subscription" : "full kit"}.
      </span>
      <Link href={item.requiredTier === "subscription" ? "/plans" : "/redeem"} className="text-link">
        {item.requiredTier === "subscription" ? "See plans" : "Activate a kit"}
      </Link>
    </div>
  );
}
