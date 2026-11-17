"use client";

import { Fragment, type ReactNode } from "react";
import { parseMarkdown, type Inline } from "@/lib/team/markdown";

// Renders a message's safe Markdown subset as React elements. Nothing is ever inserted as HTML.

export type Names = { person: (id: string) => string | null; meId: string };

function inline(c: Inline[], n: Names, key = ""): ReactNode[] {
  return c.map((x, i) => {
    const k = `${key}${i}`;
    switch (x.t) {
      case "text":
        return <Fragment key={k}>{x.v}</Fragment>;
      case "br":
        return <br key={k} />;
      case "bold":
        return <strong key={k}>{inline(x.c, n, `${k}-`)}</strong>;
      case "em":
        return <em key={k}>{inline(x.c, n, `${k}-`)}</em>;
      case "strike":
        return <s key={k}>{inline(x.c, n, `${k}-`)}</s>;
      case "code":
        return (
          <code key={k} className="st-mdCode">
            {x.v}
          </code>
        );
      case "link": {
        const internal = x.href.startsWith("/admin/");
        return (
          <a key={k} href={x.href} className="link" {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
            {inline(x.c, n, `${k}-`)}
          </a>
        );
      }
      case "mention": {
        const label = x.kind === "user" ? `@${n.person(x.id ?? "") ?? "former member"}` : x.kind === "group" ? `@${x.handle}` : `@${x.kind}`;
        const me = x.kind === "user" && x.id === n.meId;
        return (
          <span key={k} className={`st-mention ${me || x.kind === "channel" || x.kind === "here" ? "st-mentionMe" : ""}`}>
            {label}
          </span>
        );
      }
    }
  });
}

export function Markdown({ text, names }: { text: string; names: Names }) {
  const blocks = parseMarkdown(text);
  return (
    <div className="st-md">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "p":
            return <p key={i}>{inline(b.c, names)}</p>;
          case "quote":
            return <blockquote key={i}>{inline(b.c, names)}</blockquote>;
          case "code":
            return (
              <pre key={i} className="st-mdPre" data-lang={b.lang || undefined}>
                <code>{b.v}</code>
              </pre>
            );
          case "ul":
            return (
              <ul key={i}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, names)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} start={b.start}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, names)}</li>
                ))}
              </ol>
            );
        }
      })}
    </div>
  );
}
