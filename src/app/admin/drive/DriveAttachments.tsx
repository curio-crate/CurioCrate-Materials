"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { DriveCardDTO } from "@/lib/team/chat";
import { useConfirm } from "../Confirm";
import { attachToTarget, connectUrl, NotConnected, openPicker, uploadToDrive } from "./client";
import { DriveCard } from "./DriveCard";

/**
 * Google Drive files on a kit, a lesson or a to-do: attach existing files with the Picker, or drop files from the
 * desktop to upload them to the person's chosen Drive folder. Each file shows as a card; opening one shows it inside
 * Studio (/admin/drive/<id>).
 */
export function DriveAttachments({ target, title = "Google Drive files" }: { target: string; title?: string }) {
  const confirm = useConfirm();
  const [files, setFiles] = useState<DriveCardDTO[] | null>(null);
  const [canChange, setCanChange] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConnect, setNeedsConnect] = useState(false);
  const [uploads, setUploads] = useState<{ name: string; pct: number }[]>([]);
  const [over, setOver] = useState(false);

  const fetchFiles = useCallback(async () => {
    const r = await fetch(`/api/admin/google?what=files&target=${encodeURIComponent(target)}`, { cache: "no-store" });
    const d = (await r.json()) as { files?: DriveCardDTO[]; canChange?: boolean; error?: string };
    if (!r.ok) throw new Error(d.error || "Couldn't load Drive files.");
    return d;
  }, [target]);
  const apply = (d: { files?: DriveCardDTO[]; canChange?: boolean }) => {
    setFiles(d.files ?? []);
    setCanChange(!!d.canChange);
  };
  const load = async () => {
    try {
      apply(await fetchFiles());
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    let stop = false;
    fetchFiles()
      .then((d) => !stop && apply(d))
      .catch((e) => {
        if (!stop) {
          setError((e as Error).message);
          setFiles([]);
        }
      });
    return () => {
      stop = true;
    };
  }, [fetchFiles]);

  const fail = (e: unknown) => {
    if (e instanceof NotConnected) setNeedsConnect(true);
    else setError((e as Error).message);
  };

  const pick = async () => {
    setError(null);
    try {
      const picked = await openPicker({ multi: true });
      if (!picked.length) return;
      await attachToTarget(target, picked.map((p) => p.id));
      await load();
    } catch (e) {
      fail(e);
    }
  };

  const upload = async (list: FileList | File[]) => {
    setError(null);
    const all = Array.from(list).slice(0, 10);
    const ids: string[] = [];
    await Promise.all(
      all.map(async (f, i) => {
        setUploads((u) => [...u, { name: f.name, pct: 0 }]);
        try {
          const r = await uploadToDrive(f, (pct) => setUploads((u) => u.map((x) => (x.name === f.name ? { ...x, pct } : x))));
          ids[i] = r.id;
        } catch (e) {
          fail(e);
        } finally {
          setUploads((u) => u.filter((x) => x.name !== f.name));
        }
      }),
    );
    const done = ids.filter(Boolean);
    if (done.length) {
      try {
        await attachToTarget(target, done);
      } catch (e) {
        fail(e);
      }
      await load();
    }
  };

  const remove = async (f: DriveCardDTO) => {
    if (!(await confirm({ title: `Remove “${f.name}” from here?`, message: "It stays in Google Drive. Only the link here is removed." }))) return;
    await fetch("/api/admin/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "detach", target, fileId: f.id }) });
    await load();
  };

  return (
    <section
      className="st-card st-driveBox"
      data-over={over || undefined}
      aria-label={title}
      onDragOver={(e) => {
        if (canChange && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={(e) => {
        if (!canChange) return;
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files);
      }}
    >
      <div className="st-driveBoxHead">
        <h2 className="st-h2" style={{ margin: 0 }}>
          {title}
        </h2>
        {canChange && (
          <span className="st-miniBtns">
            <button type="button" className="btn btn-xs" onClick={pick}>
              <Icon name="plus" size={14} /> Attach from Drive
            </button>
            <label className="btn btn-xs btn-outline">
              <Icon name="upload" size={14} /> Upload to Drive
              <input type="file" multiple hidden onChange={(e) => (e.target.files && upload(e.target.files), (e.target.value = ""))} />
            </label>
          </span>
        )}
      </div>
      {needsConnect && (
        <p className="hint">
          Connect your Google account to use Drive here. <a href={connectUrl()} className="text-link">Connect Google Drive</a>
        </p>
      )}
      {error && (
        <p className="st-chatError" role="alert">
          {error}
        </p>
      )}
      {files === null ? <p className="hint">Loading…</p> : null}
      {files && !files.length && !uploads.length && <p className="hint">{canChange ? "No Drive files yet. Attach one, or drop files here to upload them to your Drive folder." : "No Drive files yet."}</p>}
      <div className="st-driveList">
        {files?.map((f) => <DriveCard key={f.id} file={f} onRemove={canChange ? () => remove(f) : undefined} />)}
        {uploads.map((u) => (
          <div key={u.name} className="st-drive">
            <span className="st-driveThumb">
              <Icon name="upload" size={20} />
            </span>
            <span className="st-driveText">
              <span className="st-driveName">{u.name}</span>
              <span className="st-driveMeta">Uploading to Drive… {u.pct}%</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
