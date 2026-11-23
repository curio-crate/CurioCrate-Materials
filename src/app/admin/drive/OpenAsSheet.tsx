"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { connectUrl } from "./client";

/** "Open as Google Sheet": the same rows as the CSV download, created as a Sheet in your Drive folder. */
export function OpenAsSheet({ source, className = "text-link" }: { source: string; className?: string }) {
  const [state, setState] = useState<null | "busy" | { error: string; connect?: boolean }>(null);
  const go = async () => {
    setState("busy");
    const win = window.open("about:blank", "_blank");
    try {
      const r = await fetch("/api/admin/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "sheet", source }) });
      const d = (await r.json()) as { url?: string; error?: string };
      if (!r.ok || !d.url) throw Object.assign(new Error(d.error ?? "Google Drive couldn't create the sheet."), { connect: (d.error ?? "").startsWith("Connect Google Drive") });
      if (win) win.location.href = d.url;
      else window.open(d.url, "_blank", "noopener");
      setState(null);
    } catch (e) {
      win?.close();
      setState({ error: (e as Error).message, connect: (e as { connect?: boolean }).connect });
    }
  };
  return (
    <span>
      <button type="button" className={className} onClick={go} disabled={state === "busy"} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
        <Icon name="grid" size={14} /> {state === "busy" ? "Creating sheet…" : "Open as Google Sheet"}
      </button>
      {state && state !== "busy" && (
        <span className="hint" role="alert">
          {" "}
          {state.error}{" "}
          {state.connect && (
            <a className="text-link" href={connectUrl()}>
              Connect
            </a>
          )}
        </span>
      )}
    </span>
  );
}
