import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { requireAdmin } from "@/lib/auth/viewer";
import { embedUrls, fileCard } from "@/lib/google/drive";
import { DriveCard } from "../DriveCard";
import { StudioHead } from "../../StudioHead";
import { DriveViewer } from "./DriveViewer";

export const metadata = { title: "Google Drive file" };

const placeOf = (t: string) => {
  const [kind, id] = t.split(":");
  if (kind === "kit") return { href: `/admin/kits/${id}`, label: "a kit" };
  if (kind === "lesson") return { href: `/admin/content/${id}`, label: "a lesson" };
  if (kind === "task") return { href: `/admin/tasks#task-${id}`, label: "a to-do" };
  if (kind === "channel") return { href: `/admin/chat?c=${encodeURIComponent(id)}`, label: "a conversation" };
  return { href: "/admin/chat", label: "a message" };
};

// A Google Doc, Sheet, Slides deck or other Drive file, opened inside Studio: Google's live preview (it updates as
// people edit), Google's editor embedded when Google allows it, and editing in a side window otherwise.
export default async function DriveFilePage(props: PageProps<"/admin/drive/[id]">) {
  const actor = await requireAdmin();
  const { id } = await props.params;
  const f = await fileCard(actor, id);
  if (!f) notFound();
  const urls = embedUrls({ id: f.card.id, mimeType: f.card.mimeType, webViewLink: f.card.webViewLink });
  return (
    <>
      <StudioHead title={f.card.name} sub={f.targets.length ? <>Attached to {[...new Set(f.targets.map((t) => placeOf(t).label))].join(", ")} in Studio.</> : "From your Google Drive."}>
        <a className="btn btn-sm" href={urls.open} target="_blank" rel="noopener noreferrer">
          <Icon name="share" size={15} /> Open in Google
        </a>
      </StudioHead>
      <div style={{ maxWidth: 640, marginBottom: 14 }}>
        <DriveCard file={f.card} />
      </div>
      {f.card.status === "ok" ? (
        <DriveViewer preview={urls.preview} edit={urls.edit} open={urls.open} name={f.card.name} />
      ) : (
        <p className="hint">This file can&apos;t be shown until it is shared with you in Google Drive.</p>
      )}
      {!!f.targets.length && (
        <p className="hint" style={{ marginTop: 12 }}>
          Where it is attached:{" "}
          {f.targets.map((t, i) => (
            <span key={t}>
              {i > 0 && ", "}
              <Link href={placeOf(t).href} className="text-link">
                {placeOf(t).label}
              </Link>
            </span>
          ))}
        </p>
      )}
    </>
  );
}
