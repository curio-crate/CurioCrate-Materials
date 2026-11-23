"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { DriveCardDTO } from "@/lib/team/chat";
import { LocalTime } from "../LocalTime";

const kindLabel = (mime: string) =>
  mime.includes("document") ? "Google Docs" : mime.includes("spreadsheet") ? "Google Sheets" : mime.includes("presentation") ? "Google Slides" : mime.includes("folder") ? "Folder" : mime.includes("pdf") ? "PDF" : mime.startsWith("image/") ? "Image" : mime.startsWith("video/") ? "Video" : "Drive file";

/** A Google Drive file attached somewhere in the workspace: thumbnail, title, owner, last modified, and a clear state when access is missing. */
export function DriveCard({ file, onRemove }: { file: DriveCardDTO; onRemove?: () => void }) {
  const [asked, setAsked] = useState<null | "sending" | "sent" | string>(null);
  const blocked = file.status !== "ok";
  const request = async () => {
    setAsked("sending");
    try {
      const r = await fetch("/api/admin/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "request", fileId: file.id }) });
      const d = (await r.json()) as { openUrl?: string; error?: string };
      if (!r.ok) throw new Error(d.error);
      setAsked("sent");
      if (d.openUrl) window.open(d.openUrl, "_blank", "noopener");
    } catch (e) {
      setAsked((e as Error).message || "Couldn't send the request.");
    }
  };
  return (
    <div className={`st-drive ${blocked ? "st-driveBlocked" : ""}`}>
      <span className="st-driveThumb" aria-hidden="true">
        {file.thumbnailLink && !blocked ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google-hosted thumbnail
          <img src={file.thumbnailLink} alt="" referrerPolicy="no-referrer" loading="lazy" />
        ) : file.iconLink ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google's file-type icon
          <img src={file.iconLink} alt="" referrerPolicy="no-referrer" className="st-driveIcon" />
        ) : (
          <Icon name={blocked ? "lock" : "folder"} size={22} />
        )}
      </span>
      <span className="st-driveText">
        {blocked ? (
          <span className="st-driveName">{file.status === "missing" ? "File not found in Drive" : file.name}</span>
        ) : (
          <Link href={`/admin/drive/${file.id}`} className="st-driveName">
            {file.name}
          </Link>
        )}
        <span className="st-driveMeta">
          {blocked ? (
            file.status === "missing" ? (
              "It was deleted or moved out of reach."
            ) : (
              "You don't have access to this file."
            )
          ) : (
            <>
              {kindLabel(file.mimeType)}
              {file.ownerName ? ` · ${file.ownerName}` : ""}
              {file.modifiedTime ? (
                <>
                  {" · edited "}
                  <LocalTime iso={file.modifiedTime} format="date" />
                </>
              ) : null}
              {file.stale ? <span title="Showing saved details; Google Drive couldn't be reached just now."> · saved copy</span> : null}
            </>
          )}
        </span>
        {blocked && file.status === "no_access" && (
          <span className="st-driveMeta">
            {asked === "sent" ? (
              "Request sent. Whoever attached it was told."
            ) : (
              <button type="button" className="text-link" onClick={request} disabled={asked === "sending"}>
                Request access
              </button>
            )}
            {asked && asked !== "sent" && asked !== "sending" && <span role="alert"> {asked}</span>}
          </span>
        )}
      </span>
      {!blocked && file.webViewLink && (
        <a className="st-miniBtn" href={file.webViewLink} target="_blank" rel="noopener noreferrer" aria-label={`Open ${file.name} in Google Drive`} title="Open in Google Drive">
          <Icon name="share" size={14} />
        </a>
      )}
      {onRemove && (
        <button type="button" className="st-miniBtn" onClick={onRemove} aria-label={`Remove ${file.name}`} title="Remove from here (stays in Drive)">
          <Icon name="x" size={14} />
        </button>
      )}
    </div>
  );
}
