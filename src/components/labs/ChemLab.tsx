"use client";

import { useEffect, useRef } from "react";
import styles from "./chem-lab.module.css";

/*
 * A chemistry lab (labs/chemistry/*.html), shown in a frame exactly as it was built: nothing here restyles it.
 * It is our own code on our own origin, so this page can do two things from outside, without editing the lab:
 *   - point its "All labs" and "Next lab" links at the site's pages,
 *   - save the lab as finished when the student reaches its last card.
 */
export function ChemLab({ slug, title, homeHref, save }: { slug: string; title: string; homeHref: string; save: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let observer: MutationObserver | null = null;
    let saved = false;

    const sync = (doc: Document) => {
      for (const a of doc.querySelectorAll<HTMLAnchorElement>('a[href$=".html"]')) {
        const next = /^lab\d+-(.+)\.html$/.exec(a.getAttribute("href") ?? "");
        a.href = next ? `/labs/${next[1]}` : homeHref;
        a.target = "_top";
      }
      if (save && !saved && doc.querySelector(".nbcheck .fin")) {
        saved = true;
        fetch(`/api/labs/${slug}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ finished: "yes" }) })
          .then((r) => {
            if (!r.ok) saved = false;
          })
          .catch(() => {
            saved = false; // offline: tried again the next time the lab changes
          });
      }
    };
    const attach = () => {
      const doc = el.contentDocument;
      if (!doc?.getElementById("app")) return;
      observer?.disconnect();
      observer = new MutationObserver(() => sync(doc));
      observer.observe(doc.body, { childList: true, subtree: true });
      sync(doc);
    };

    el.addEventListener("load", attach);
    if (el.contentDocument?.readyState === "complete") attach(); // loaded before this page's code ran
    return () => {
      el.removeEventListener("load", attach);
      observer?.disconnect();
    };
  }, [slug, homeHref, save]);

  return (
    <div className={styles.wrap}>
      <iframe ref={frame} src={`/api/labs/${slug}/app`} title={title} className={styles.frame} allow="fullscreen" data-testid="chem-lab" />
      <div className={styles.bar}>
        <button type="button" className="btn btn-xs btn-outline" onClick={() => frame.current?.requestFullscreen?.().catch(() => {})}>
          Full screen
        </button>
      </div>
    </div>
  );
}
