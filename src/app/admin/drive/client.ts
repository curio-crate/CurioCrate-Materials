"use client";

// Google Drive in the browser: the Google Picker (attach existing files, choose a folder) and direct uploads to Drive
// (resumable session opened by our server, file bytes sent straight from the browser to Google).

export type DriveSession = { token: string; apiKey: string; appId: string; clientId: string; connected: boolean; folderId?: string | null; folderName?: string | null };
export type Picked = { id: string; name: string; mimeType: string };

declare global {
  interface Window {
    gapi?: { load: (lib: string, cb: () => void) => void };
    google?: { picker: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}

export class NotConnected extends Error {}

export async function driveSession(): Promise<DriveSession> {
  const r = await fetch("/api/admin/google?what=token", { cache: "no-store" });
  const d = (await r.json().catch(() => ({}))) as DriveSession & { error?: string };
  if (r.status === 409) throw new NotConnected(d.error ?? "Connect Google Drive first.");
  if (!r.ok) throw new Error(d.error ?? "Google Drive isn't available.");
  return d;
}

let loading: Promise<void> | null = null;
function loadPicker() {
  if (window.google?.picker) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = () => window.gapi!.load("picker", () => resolve());
    s.onerror = () => {
      loading = null;
      reject(new Error("The Google Picker couldn't load. Check your connection."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Opens the Google Picker. `folders` picks a folder instead of files. Resolves with what was picked (empty if cancelled). */
export async function openPicker(opts: { multi?: boolean; folders?: boolean } = {}): Promise<Picked[]> {
  const s = await driveSession();
  if (!s.apiKey) throw new Error("The Google Picker needs GOOGLE_API_KEY and GOOGLE_PROJECT_NUMBER (docs/workspace/oauth-google.md).");
  await loadPicker();
  const P = window.google!.picker;
  return new Promise((resolve) => {
    const view = opts.folders
      ? new P.DocsView(P.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes("application/vnd.google-apps.folder")
      : new P.DocsView(P.ViewId.DOCS).setIncludeFolders(true).setOwnedByMe(false);
    let b = new P.PickerBuilder()
      .setOAuthToken(s.token)
      .setDeveloperKey(s.apiKey)
      .setAppId(s.appId)
      .setOrigin(window.location.origin)
      .addView(view)
      .addView(new P.DocsView(P.ViewId.RECENTLY_PICKED))
      .setTitle(opts.folders ? "Choose a Drive folder for uploads" : "Attach from Google Drive")
      .setCallback((data: { action: string; docs?: { id: string; name: string; mimeType: string }[] }) => {
        if (data.action === P.Action.PICKED) resolve((data.docs ?? []).map((d) => ({ id: d.id, name: d.name, mimeType: d.mimeType })));
        else if (data.action === P.Action.CANCEL) resolve([]);
      });
    if (!opts.folders) b = b.addView(new P.DocsUploadView());
    if (opts.multi) b = b.enableFeature(P.Feature.MULTISELECT_ENABLED);
    if (!opts.folders) b = b.enableFeature(P.Feature.SUPPORT_DRIVES);
    b.build().setVisible(true);
  });
}

/** Uploads a file from the desktop into the person's chosen Drive folder. Resolves with the new Drive file id. */
export async function uploadToDrive(file: File, onPct: (n: number) => void, folderId?: string | null): Promise<{ id: string; name: string }> {
  const r = await fetch("/api/admin/google", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "upload", name: file.name, mimeType: file.type || "application/octet-stream", size: file.size, folderId }) });
  const d = (await r.json().catch(() => ({}))) as { uploadUrl?: string; error?: string };
  if (r.status === 409 || (d.error ?? "").startsWith("Connect Google Drive")) throw new NotConnected(d.error ?? "Connect Google Drive first.");
  if (!r.ok || !d.uploadUrl) throw new Error(d.error ?? "Google Drive refused the upload.");
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", d.uploadUrl!);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      try {
        const f = JSON.parse(xhr.responseText) as { id: string; name: string };
        if (xhr.status < 300 && f.id) resolve(f);
        else reject(new Error(`Google Drive refused the file (${xhr.status}).`));
      } catch {
        reject(new Error("Google Drive didn't confirm the upload."));
      }
    };
    xhr.onerror = () => reject(new Error("Upload to Drive failed. Check your connection."));
    xhr.send(file);
  });
}

export async function attachToTarget(target: string, fileIds: string[]) {
  const r = await fetch("/api/admin/google", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "attach", target, fileIds }) });
  const d = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(d.error ?? "Couldn't attach the file.");
  return d;
}

export const connectUrl = () => `/api/admin/google/start?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
