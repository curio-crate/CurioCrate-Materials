import { notFound } from "next/navigation";
import { assetPicker } from "@/lib/assets";
import { contentForEdit, LESSON_TYPES, lessonsForParentSelect } from "@/lib/cms";
import { listAllKits, TYPE_LABEL } from "@/lib/content";
import { linksOf } from "@/lib/pipeline";
import { reviewHistory, submitterOf } from "@/lib/review";
import { STATE_LABEL, asLessonState } from "@/lib/review-shared";
import { listComments } from "@/lib/team/comments";
import styles from "../../admin.module.css";
import { Notice } from "../../Notice";
import { ContentEditor } from "../ContentEditor";
import { LessonWorkspace } from "../LessonWorkspace";
import { DriveAttachments } from "../../drive/DriveAttachments";
import { requireAdmin } from "@/lib/auth/viewer";

export const metadata = { title: "Edit content" };

export default async function EditContent(props: PageProps<"/admin/content/[id]">) {
  const actor = await requireAdmin("lessons");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const data = await contentForEdit(id);
  if (!data) notFound();
  const item = data.item;
  const reviewed = !item.parentId && (LESSON_TYPES.includes(item.type) || item.type === "lab");
  const [kits, parents, history, submitter, comments, links, picker] = await Promise.all([
    listAllKits(),
    lessonsForParentSelect(null),
    reviewed ? reviewHistory(item.id) : [],
    reviewed ? submitterOf(item.id) : null,
    reviewed ? listComments("lesson", item.id) : [],
    reviewed ? linksOf("lesson", item.id) : [],
    reviewed ? assetPicker() : [],
  ]);
  return (
    <>
      <Notice sp={sp} />
      <span className="eyebrow">
        {TYPE_LABEL[item.type]}
        {reviewed ? ` · ${STATE_LABEL[asLessonState(item.state)]}` : ""}
      </span>
      <h1 className={`h2 ${styles.title}`}>{item.title}</h1>
      <ContentEditor item={item} kits={kits} parents={parents} resources={data.children} defaults={{ type: item.type, kitId: "", parentId: "" }} />
      <div style={{ marginTop: 16 }}>
        <DriveAttachments target={`lesson:${item.id}`} title="Google Drive files for this lesson (for the team, not shown to teachers)" />
      </div>
      {reviewed && <LessonWorkspace item={item} role={actor.role} adminId={actor.adminId} submitterId={submitter} history={history} comments={comments} links={links} picker={picker} />}
    </>
  );
}
