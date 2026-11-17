// Rich text for chat: a small, safe Markdown subset parsed into tokens. Shared by the server (mentions, links) and the
// browser (rendering). Nothing here produces HTML; the React renderer maps tokens to elements, so a message can never
// inject markup. Supported: **bold**, _italic_ / *italic*, ~strike~, `code`, ```code blocks```, > quotes, - lists,
// 1. lists, [text](url), bare URLs, <@userId> mentions, @channel, @here, @group-handle, line breaks.

export type Inline =
  | { t: "text"; v: string }
  | { t: "bold"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "strike"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "link"; href: string; c: Inline[] }
  | { t: "mention"; kind: "user" | "channel" | "here" | "group"; id?: string; handle?: string }
  | { t: "br" };

export type Block =
  | { t: "p"; c: Inline[] }
  | { t: "quote"; c: Inline[] }
  | { t: "code"; lang: string; v: string }
  | { t: "ul"; items: Inline[][] }
  | { t: "ol"; items: Inline[][]; start: number };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const URL_RE = /https?:\/\/[^\s<>()"'`]+[^\s<>()"'`.,;:!?]/g;
const SAFE_HREF = /^(https?:\/\/|\/admin\/|mailto:)/i;

export const safeHref = (href: string) => (SAFE_HREF.test(href) ? href : null);

/** Inline parsing of one line (no block structure). */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ t: "text", v: buf });
    buf = "";
  };
  let i = 0;
  const rest = () => src.slice(i);
  while (i < src.length) {
    const r = rest();
    let m: RegExpMatchArray | null;
    if (src[i] === "`") {
      m = r.match(/^`([^`\n]+)`/);
      if (m) {
        flush();
        out.push({ t: "code", v: m[1] });
        i += m[0].length;
        continue;
      }
    }
    if ((m = r.match(/^\*\*(?=\S)([\s\S]*?\S)\*\*/))) {
      flush();
      out.push({ t: "bold", c: parseInline(m[1]) });
      i += m[0].length;
      continue;
    }
    if ((m = r.match(/^(?:\*(?=\S)([^*\n]*?\S)\*|(?<![\w])_(?=\S)([^_\n]*?\S)_(?![\w]))/))) {
      flush();
      out.push({ t: "em", c: parseInline(m[1] ?? m[2]) });
      i += m[0].length;
      continue;
    }
    if ((m = r.match(/^~(?=\S)([^~\n]*?\S)~/))) {
      flush();
      out.push({ t: "strike", c: parseInline(m[1]) });
      i += m[0].length;
      continue;
    }
    if ((m = r.match(/^\[([^\]\n]+)\]\(([^)\s]+)\)/))) {
      const href = safeHref(m[2]);
      flush();
      if (href) out.push({ t: "link", href, c: parseInline(m[1]) });
      else out.push({ t: "text", v: m[1] });
      i += m[0].length;
      continue;
    }
    if ((m = r.match(new RegExp(`^<@(${UUID})>`, "i")))) {
      flush();
      out.push({ t: "mention", kind: "user", id: m[1].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if ((i === 0 || /[\s(]/.test(src[i - 1])) && (m = r.match(/^@(channel|here|everyone)(?![\w-])/))) {
      flush();
      out.push({ t: "mention", kind: m[1] === "here" ? "here" : "channel" });
      i += m[0].length;
      continue;
    }
    if ((i === 0 || /[\s(]/.test(src[i - 1])) && (m = r.match(/^@([a-z0-9][a-z0-9-]{1,31})(?![\w-])/i))) {
      flush();
      out.push({ t: "mention", kind: "group", handle: m[1].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if (src[i] === "h" && (m = r.match(/^https?:\/\/[^\s<>()"'`]+[^\s<>()"'`.,;:!?]/))) {
      flush();
      out.push({ t: "link", href: m[0], c: [{ t: "text", v: m[0] }] });
      i += m[0].length;
      continue;
    }
    buf += src[i];
    i++;
  }
  flush();
  return out;
}

/** Block parsing of a whole message. */
export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r/g, "").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  const para: Inline[] = [];
  const flushPara = () => {
    while (para.length && para[para.length - 1].t === "br") para.pop();
    if (para.length) blocks.push({ t: "p", c: [...para] });
    para.length = 0;
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```\s*([\w+-]*)\s*$/);
    if (fence) {
      flushPara();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++]);
      i++;
      blocks.push({ t: "code", lang: fence[1], v: body.join("\n") });
      continue;
    }
    if (/^>\s?/.test(line)) {
      flushPara();
      const q: Inline[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        if (q.length) q.push({ t: "br" });
        q.push(...parseInline(lines[i].replace(/^>\s?/, "")));
        i++;
      }
      blocks.push({ t: "quote", c: q });
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      flushPara();
      const items: Inline[][] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(parseInline(lines[i++].replace(/^\s*[-*•]\s+/, "")));
      blocks.push({ t: "ul", items });
      continue;
    }
    const ol = line.match(/^\s*(\d+)[.)]\s+/);
    if (ol) {
      flushPara();
      const items: Inline[][] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(parseInline(lines[i++].replace(/^\s*\d+[.)]\s+/, "")));
      blocks.push({ t: "ol", items, start: Number(ol[1]) || 1 });
      continue;
    }
    if (line.trim() === "") {
      flushPara();
      i++;
      continue;
    }
    if (para.length) para.push({ t: "br" });
    para.push(...parseInline(line));
    i++;
  }
  flushPara();
  return blocks;
}

/** Plain text of a message (search, previews, notifications). */
export function plainText(src: string, names?: Map<string, string>): string {
  const inl = (c: Inline[]): string =>
    c
      .map((x) => {
        switch (x.t) {
          case "text":
          case "code":
            return x.v;
          case "br":
            return "\n";
          case "mention":
            return x.kind === "user" ? `@${names?.get(x.id ?? "") ?? "someone"}` : `@${x.kind === "group" ? x.handle : x.kind}`;
          case "link":
            return inl(x.c);
          default:
            return inl(x.c);
        }
      })
      .join("");
  return parseMarkdown(src)
    .map((b) => (b.t === "code" ? b.v : b.t === "ul" || b.t === "ol" ? b.items.map(inl).join("\n") : inl(b.c)))
    .join("\n")
    .trim();
}

/** Every mention token in a message, in order, without duplicates. */
export function extractMentions(src: string) {
  const out: { kind: "user" | "channel" | "here" | "group"; id?: string; handle?: string }[] = [];
  const seen = new Set<string>();
  const walk = (c: Inline[]) => {
    for (const x of c) {
      if (x.t === "mention") {
        const key = `${x.kind}:${x.id ?? x.handle ?? ""}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ kind: x.kind, id: x.id, handle: x.handle });
        }
      } else if ("c" in x) walk(x.c);
    }
  };
  for (const b of parseMarkdown(src)) {
    if (b.t === "ul" || b.t === "ol") b.items.forEach(walk);
    else if (b.t !== "code") walk(b.c);
  }
  return out;
}

/** Every URL in a message (bare or in a link), without duplicates, at most 5. */
export function extractUrls(src: string) {
  const out = new Set<string>();
  const walk = (c: Inline[]) => {
    for (const x of c) {
      if (x.t === "link") out.add(x.href);
      else if ("c" in x) walk(x.c);
    }
  };
  for (const b of parseMarkdown(src)) {
    if (b.t === "ul" || b.t === "ol") b.items.forEach(walk);
    else if (b.t !== "code") walk(b.c);
  }
  return [...out].slice(0, 5);
}

/** Builds the mention token the composer inserts for a person. */
export const mentionToken = (adminId: string) => `<@${adminId}>`;
export const URL_PATTERN = URL_RE;
