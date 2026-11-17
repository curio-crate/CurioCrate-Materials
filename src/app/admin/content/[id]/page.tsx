import { notFound } from "next/navigation";
import { contentForEdit, lessonsForParentSelect } from "@/lib/cms";
import { listAllKits, TYPE_LABEL } from "@/lib/content";
import styles from "../../admin.module.css";
import { Notice } from "../../Notice";
import { ContentEditor } from "../ContentEditor";
import { DriveAttachments } from "../../drive/DriveAttachments";
import { requireAdmin } from "@/lib/auth/viewer";

export const metadata = { title: "Edit content" };

export default async function EditContent(props: PageProps<"/admin/content/[id]">) {
  await requireAdmin("lessons");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const data = await contentForEdit(id);
  if (!data) notFound();
  const [kits, parents] = await Promise.all([listAllKits(), lessonsForParentSelect(null)]);
  return (
    <>
      <Notice sp={sp} />
      <span className="eyebrow">{TYPE_LABEL[data.item.type]}</span>
      <h1 className={`h2 ${styles.title}`}>{data.item.title}</h1>
      <ContentEditor item={data.item} kits={kits} parents={parents} resources={data.children} defaults={{ type: data.item.type, kitId: "", parentId: "" }} />
      <div style={{ marginTop: 16 }}>
        <DriveAttachments target={`lesson:${data.item.id}`} title="Google Drive files for this lesson (for the team, not shown to teachers)" />
      </div>
    </>
  );
}
