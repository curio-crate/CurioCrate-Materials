// Browser-side helpers shared by the chat components.

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init, headers: init?.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : undefined });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) throw new Error("Your Studio sign-in expired. Sign in again.");
  if (!r.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export function putFile(url: string, file: File, headers: Record<string, string>, onPct: (n: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload refused (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    xhr.send(file);
  });
}

export type PersonLite = { id: string; name: string; role: string; avatarKey: string | null };
