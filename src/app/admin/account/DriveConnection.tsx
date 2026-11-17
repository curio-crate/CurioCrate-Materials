"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { openPicker } from "../drive/client";

// My account → Google Drive: connect your own Google account (drive.file scope), choose the folder uploads go to,
// disconnect.
export function DriveConnection({ configured, picker, status, flash }: { configured: boolean; picker: boolean; status: { connected: boolean; email?: string; folderName?: string | null }; flash: string | null }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(flash);
  const post = async (body: object) => {
    const r = await fetch("/api/admin/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error ?? "Couldn't save.");
    return d;
  };
  const chooseFolder = async () => {
    setMsg(null);
    try {
      const [f] = await openPicker({ folders: true });
      if (!f) return;
      await post({ what: "folder", folderId: f.id, folderName: f.name });
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <section className="st-card stack" style={{ maxWidth: 560, gap: 12, marginBottom: 16 }} aria-labelledby="drive-h" id="drive">
      <h2 id="drive-h" className="st-h2">
        Google Drive
      </h2>
      {!configured ? (
        <p className="hint">Not set up on this site yet: an admin adds GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (docs/workspace/oauth-google.md).</p>
      ) : status.connected ? (
        <>
          <p className="st-sub">
            Connected as <strong>{status.email}</strong>. Studio only sees files you pick or upload through Studio, never the rest of your Drive.
          </p>
          <p className="st-sub">
            Uploads go to: <strong>{status.folderName ?? "My Drive (top level)"}</strong>{" "}
            {picker ? (
              <button type="button" className="text-link" onClick={chooseFolder}>
                Choose a folder
              </button>
            ) : (
              <span className="hint">(choosing a folder needs GOOGLE_API_KEY and GOOGLE_PROJECT_NUMBER)</span>
            )}
          </p>
          <div>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={async () => {
                await post({ what: "disconnect" }).catch(() => {});
                router.refresh();
              }}
            >
              Disconnect Google Drive
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="st-sub">Connect your Google account to attach Drive files to messages, kits and lessons, drop files from your computer into Drive, and open Docs, Sheets and Slides inside Studio.</p>
          <div>
            <a className="btn btn-sm btn-solid" href="/api/admin/google/start?next=/admin/account%23drive">
              <Icon name="folder" size={15} /> Connect Google Drive
            </a>
          </div>
        </>
      )}
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
