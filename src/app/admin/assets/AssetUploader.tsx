"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { ASSET_ACCEPT, assetKindOf, IMAGE_MAX_EDGE, IMAGE_QUALITY, IMAGE_RECOMPRESS_BYTES, THUMB_EDGE } from "@/lib/assets-shared";

type Item = { key: string; name: string; pct: number; state: "working" | "done" | "error"; error?: string };

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) throw new Error("Your Studio sign-in expired. Sign in again, then retry.");
  if (!r.ok) throw new Error(data.error ?? "Upload failed.");
  return data;
}

function put(url: string, body: Blob, headers: Record<string, string>, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Storage refused the upload (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    xhr.send(body);
  });
}

function loadImage(file: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That image can't be read."));
    img.src = url;
  });
}

function draw(img: HTMLImageElement, edge: number, type: string, quality: number) {
  const w = img.naturalWidth || 800;
  const h = img.naturalHeight || 600;
  const scale = Math.min(1, edge / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, quality));
}

function videoDuration(file: File) {
  return new Promise<number | null>((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 8000);
    v.src = url;
  });
}

/**
 * Applies the library's compression rules in the browser: photos scaled to IMAGE_MAX_EDGE and, when still large,
 * re-encoded as WebP; a THUMB_EDGE JPEG thumbnail for every image and diagram. GIFs, SVGs, videos and PDFs keep
 * their original bytes.
 */
async function prepare(file: File) {
  const kind = assetKindOf(file.name);
  let body: Blob = file;
  let fileName = file.name;
  let thumb: Blob | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let durationSec: number | null = null;
  if (kind === "image" || kind === "diagram") {
    const img = await loadImage(file);
    width = img.naturalWidth || null;
    height = img.naturalHeight || null;
    thumb = await draw(img, THUMB_EDGE, "image/jpeg", 0.8);
    if (kind === "image" && !/\.gif$/i.test(file.name)) {
      const tooBig = Math.max(img.naturalWidth, img.naturalHeight) > IMAGE_MAX_EDGE;
      if (tooBig || file.size > IMAGE_RECOMPRESS_BYTES) {
        const keepType = /\.png$/i.test(file.name) && !tooBig ? "image/png" : /\.jpe?g$/i.test(file.name) ? "image/jpeg" : "image/webp";
        let out = await draw(img, IMAGE_MAX_EDGE, keepType, IMAGE_QUALITY);
        if (out && out.size > IMAGE_RECOMPRESS_BYTES && keepType !== "image/webp") out = await draw(img, IMAGE_MAX_EDGE, "image/webp", IMAGE_QUALITY);
        if (out && out.size < file.size) {
          body = out;
          const ext = out.type === "image/webp" ? "webp" : out.type === "image/png" ? "png" : "jpg";
          fileName = file.name.replace(/\.[^.]+$/, "") + "." + ext;
          const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
          width = Math.round(img.naturalWidth * scale);
          height = Math.round(img.naturalHeight * scale);
        }
      }
    }
  }
  if (kind === "video") durationSec = await videoDuration(file);
  return { body, fileName, thumb, width, height, durationSec };
}

export function AssetUploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const upload = async (files: File[]) => {
    for (const file of files) {
      const key = `${file.name}-${file.size}-${Date.now()}`;
      setItems((xs) => [...xs, { key, name: file.name, pct: 0, state: "working" }]);
      try {
        if (!assetKindOf(file.name)) throw new Error("Unsupported file type.");
        const p = await prepare(file);
        const target = await post<{ key: string; url: string; headers: Record<string, string> }>("/api/admin/assets/sign", { name: p.fileName, size: p.body.size });
        await put(target.url, p.body, target.headers, (pct) => patch(key, { pct }));
        let thumbKey: string | null = null;
        if (p.thumb) {
          const t = await post<{ key: string; url: string; headers: Record<string, string> }>("/api/admin/assets/sign", { name: "thumb.jpg", size: p.thumb.size, thumb: true });
          await put(t.url, p.thumb, t.headers, () => {});
          thumbKey = t.key;
        }
        await post("/api/admin/assets", { key: target.key, thumbKey, name: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), fileName: p.fileName, width: p.width, height: p.height, durationSec: p.durationSec, originalBytes: file.size });
        patch(key, { state: "done", pct: 100 });
      } catch (e) {
        patch(key, { state: "error", error: (e as Error).message });
      }
    }
    router.refresh();
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <label
        className="st-drop"
        data-over={over || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          upload([...e.dataTransfer.files]);
        }}
      >
        <Icon name="plus" size={18} />
        <span className="st-dropTitle">Drop images, diagrams, videos or PDFs here, or choose files</span>
        <input
          ref={input}
          type="file"
          multiple
          accept={ASSET_ACCEPT}
          className="sr-only"
          onChange={(e) => {
            upload([...(e.target.files ?? [])]);
            if (input.current) input.current.value = "";
          }}
        />
      </label>
      {!!items.length && (
        <ul className="stack" style={{ gap: 4, listStyle: "none", padding: 0 }} aria-live="polite">
          {items.map((x) => (
            <li key={x.key} className="hint">
              {x.name}: {x.state === "done" ? "added" : x.state === "error" ? <span style={{ color: "var(--st-danger)" }}>{x.error}</span> : `${x.pct}%`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
