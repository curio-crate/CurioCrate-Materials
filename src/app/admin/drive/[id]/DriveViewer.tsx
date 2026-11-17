"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Google serves its editors with frame restrictions for most outside sites, so "Edit here" tries Google's embedded
// editor and, if Google shows a blank or refused frame, "Edit in a side window" opens the editor next to Studio.
// The preview updates as people edit; Studio refreshes the card when the side window is closed and Studio is in front again.
export function DriveViewer({ preview, edit, open, name }: { preview: string; edit: string | null; open: string; name: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"preview" | "edit">("preview");
  const [win, setWin] = useState<Window | null>(null);
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!win) return;
    const onFocus = () => {
      if (win.closed) {
        setWin(null);
        setN((x) => x + 1);
        router.refresh();
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [win, router]);

  const side = () => {
    const w = Math.min(1100, Math.round(window.screen.availWidth * 0.55));
    const h = window.screen.availHeight - 40;
    setWin(window.open(open, `gdrive-${name}`, `popup=yes,width=${w},height=${h},left=${window.screen.availWidth - w},top=0`));
  };

  return (
    <section className="st-driveViewer" aria-label={`${name} in Google`}>
      <div className="st-tabs" role="tablist" style={{ marginBottom: 8 }}>
        <button type="button" role="tab" className="st-tab" aria-selected={mode === "preview"} onClick={() => setMode("preview")}>
          Preview
        </button>
        {edit && (
          <button type="button" role="tab" className="st-tab" aria-selected={mode === "edit"} onClick={() => setMode("edit")}>
            Edit here
          </button>
        )}
        {edit && (
          <button type="button" className="btn btn-xs" onClick={side} style={{ marginLeft: "auto" }}>
            Edit in a side window
          </button>
        )}
      </div>
      {mode === "edit" && <p className="hint">If Google shows a blank page or asks you to sign in here, use “Edit in a side window”. Changes save in Google automatically.</p>}
      <iframe
        key={`${mode}-${n}`}
        src={mode === "edit" && edit ? edit : preview}
        title={`${name} (${mode === "edit" ? "editor" : "preview"})`}
        className="st-driveFrame"
        allow="clipboard-read; clipboard-write; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </section>
  );
}
