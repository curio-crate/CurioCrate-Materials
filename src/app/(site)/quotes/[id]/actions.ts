"use server";

import { redirect } from "next/navigation";
import { requireSchool } from "@/lib/auth/viewer";
import { putObject } from "@/lib/storage";
import { attachPo } from "@/lib/store";

const OK_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" };

/** The school's PO: a number, and optionally the PO file (PDF or photo, up to 10 MB). Stored privately. */
export async function uploadPoAction(form: FormData) {
  const id = String(form.get("id") ?? "");
  const v = await requireSchool(`/quotes/${id}`);
  const poNumber = String(form.get("po") ?? "").trim();
  if (poNumber.length < 2) redirect(`/quotes/${id}?error=${encodeURIComponent("Type the PO number.")}`);
  const file = form.get("file");
  let key: string | null = null;
  if (file instanceof File && file.size > 0) {
    const ext = OK_TYPES[file.type];
    if (!ext || file.size > 10 * 1024 * 1024) redirect(`/quotes/${id}?error=${encodeURIComponent("Attach a PDF, PNG or JPG under 10 MB.")}`);
    key = `po/${id}/po.${ext}`;
    await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
  }
  const q = await attachPo(id, v.org.id, poNumber, key);
  if (!q) redirect(`/quotes/${id}?error=${encodeURIComponent("This quote can't take a PO any more.")}`);
  redirect(`/quotes/${id}?po=1`);
}
