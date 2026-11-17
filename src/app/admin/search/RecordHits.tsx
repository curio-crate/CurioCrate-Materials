"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { SearchHit } from "@/lib/ops";

const GROUPS: { type: SearchHit["type"]; label: string; icon: string }[] = [
  { type: "kit", label: "Kits", icon: "box" },
  { type: "lesson", label: "Lessons", icon: "interactive" },
  { type: "task", label: "To-dos", icon: "todo" },
  { type: "drive", label: "Links on kits and lessons", icon: "folder" },
  { type: "asset", label: "Assets", icon: "grid" },
];

// Kits, lessons, to-dos, links and assets matching the search (shown with the message and Drive results).
export function RecordHits({ q }: { q: string }) {
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  useEffect(() => {
    const term = q.replace(/\b(in|from|after|before|on|has|is):\S+/g, "").replace(/["-]/g, " ").trim();
    if (term.length < 2) return;
    let stop = false;
    fetch(`/api/admin/search/records?q=${encodeURIComponent(term)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { hits: [] }))
      .then((d: { hits: SearchHit[] }) => !stop && setHits(d.hits))
      .catch(() => !stop && setHits([]));
    return () => {
      stop = true;
    };
  }, [q]);
  if (!hits?.length) return null;
  return (
    <>
      {GROUPS.filter((g) => hits.some((h) => h.type === g.type)).map((g) => (
        <section key={g.type} className="stack" style={{ gap: 8 }} aria-labelledby={`sr-${g.type}`}>
          <h2 id={`sr-${g.type}`} className="st-h2">
            {g.label}
          </h2>
          <ul className="st-list">
            {hits
              .filter((h) => h.type === g.type)
              .map((h) => (
                <li key={h.type + h.id}>
                  <Link href={h.href} className="st-row" {...(h.type === "drive" ? { target: "_blank", rel: "noreferrer" } : {})}>
                    <span className="st-rowIcon" aria-hidden="true">
                      <Icon name={g.icon} size={20} />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="st-rowTitle">{h.title}</span>
                      <span className="st-rowMeta">{h.detail}</span>
                    </span>
                    <span className="st-rowGo" aria-hidden="true">
                      <Icon name="chevron" size={18} />
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}
