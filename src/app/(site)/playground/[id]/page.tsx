import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LabEditor from "../editor/LabEditor";
import { requireTeacher } from "@/lib/auth/viewer";
import { canDesign } from "@/lib/lab-studio/designers";
import { loadEditorData } from "@/lib/lab-studio/editor-data";
import { NoAccess } from "../NoAccess";

export const metadata: Metadata = { title: "Lab editor" };

export default async function LabEditorPage(props: PageProps<"/playground/[id]">) {
  const { id } = await props.params;
  const v = await requireTeacher(`/playground/${id}`);
  if (!(await canDesign(v.teacher.id))) return <NoAccess />;
  const data = await loadEditorData(v, id);
  if (!data) notFound();
  return <LabEditor key={id} data={data} />;
}
