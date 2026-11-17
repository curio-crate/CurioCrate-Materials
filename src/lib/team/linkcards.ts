import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { channels, contentItems, driveFiles, kits, linkPreviews, tasks } from "@/db/schema";
import { env } from "../env";

// Rich cards for links in messages (docs/workspace/00-audit.md 4.9). Links to workspace records (a kit, a lesson, a
// to-do, a channel) and Google Drive files resolve from our own database every time, so the card shows the current
// title and state. Outside pages are fetched once (3 s timeout, 300 KB cap, no cookies) and cached in link_previews.

export type LinkCard = {
  url: string;
  kind: "kit" | "lesson" | "task" | "channel" | "drive" | "external";
  refId?: string;
  title: string;
  description: string;
  image?: string | null;
  site?: string | null;
  state?: string | null;
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** The workspace path of a link, if it points at Studio (relative or on the Studio host). */
function studioPath(url: string) {
  if (url.startsWith("/admin")) return url;
  try {
    const u = new URL(url);
    const studio = new URL(env.studioUrl());
    if (u.host === studio.host || u.host === "studio.curiocrate.org" || u.host === "localhost:3000") return u.pathname + u.search + u.hash;
  } catch {}
  return null;
}

export function classifyLink(url: string): { kind: LinkCard["kind"]; id: string } | null {
  const p = studioPath(url);
  if (p) {
    let m = new RegExp(`^/admin/kits/(${UUID})`, "i").exec(p);
    if (m) return { kind: "kit", id: m[1].toLowerCase() };
    m = new RegExp(`^/admin/content/(${UUID})`, "i").exec(p);
    if (m) return { kind: "lesson", id: m[1].toLowerCase() };
    m = new RegExp(`^/admin/tasks.*#task-(${UUID})`, "i").exec(p);
    if (m) return { kind: "task", id: m[1].toLowerCase() };
    m = /^\/admin\/chat\?c=([^&#]+)/.exec(p);
    if (m) return { kind: "channel", id: decodeURIComponent(m[1]) };
    m = /^\/admin\/drive\/([\w-]{10,})/.exec(p);
    if (m) return { kind: "drive", id: m[1] };
    return null;
  }
  const g = driveFileId(url);
  if (g) return { kind: "drive", id: g };
  return /^https?:\/\//.test(url) ? { kind: "external", id: url } : null;
}

/** A Google Drive / Docs / Sheets / Slides file id from its URL. */
export function driveFileId(url: string) {
  try {
    const u = new URL(url);
    if (!/(^|\.)(docs|drive)\.google\.com$/.test(u.hostname)) return null;
    const m = /\/d\/([\w-]{10,})/.exec(u.pathname);
    if (m) return m[1];
    const q = u.searchParams.get("id");
    return q && /^[\w-]{10,}$/.test(q) ? q : null;
  } catch {
    return null;
  }
}

/** Cards for a set of URLs (any mix). Unknown records and unfetched pages are left out (the link stays a plain link). */
export async function resolveCards(urls: string[]): Promise<Map<string, LinkCard>> {
  const out = new Map<string, LinkCard>();
  if (!urls.length) return out;
  const d = await db();
  const parsed = urls.map((url) => ({ url, c: classifyLink(url) })).filter((x): x is { url: string; c: NonNullable<ReturnType<typeof classifyLink>> } => !!x.c);
  const ids = (k: LinkCard["kind"]) => [...new Set(parsed.filter((p) => p.c.kind === k).map((p) => p.c.id))];
  const [kitRows, lessonRows, taskRows, chanRows, driveRows, extRows] = await Promise.all([
    ids("kit").length ? d.select().from(kits).where(inArray(kits.id, ids("kit"))) : [],
    ids("lesson").length ? d.select().from(contentItems).where(inArray(contentItems.id, ids("lesson"))) : [],
    ids("task").length ? d.select().from(tasks).where(inArray(tasks.id, ids("task"))) : [],
    ids("channel").length ? d.select().from(channels).where(inArray(channels.id, ids("channel"))) : [],
    ids("drive").length ? d.select().from(driveFiles).where(inArray(driveFiles.id, ids("drive"))) : [],
    ids("external").length ? d.select().from(linkPreviews).where(inArray(linkPreviews.url, ids("external"))) : [],
  ]);
  for (const { url, c } of parsed) {
    if (c.kind === "kit") {
      const k = kitRows.find((r) => r.id === c.id);
      if (k) out.set(url, { url, kind: "kit", refId: k.id, title: k.name, description: k.tagline, state: k.status, site: "Kit" });
    } else if (c.kind === "lesson") {
      const l = lessonRows.find((r) => r.id === c.id);
      if (l) out.set(url, { url, kind: "lesson", refId: l.id, title: l.title, description: l.summary, site: "Lesson" });
    } else if (c.kind === "task") {
      const t = taskRows.find((r) => r.id === c.id);
      if (t) out.set(url, { url, kind: "task", refId: t.id, title: t.title, description: `Due ${t.dueAt.toISOString().slice(0, 10)}`, state: t.status, site: "To-do" });
    } else if (c.kind === "channel") {
      // Private channel names are not shown to people outside them: the card only names public channels.
      const ch = chanRows.find((r) => r.id === c.id);
      if (ch && ch.kind === "public") out.set(url, { url, kind: "channel", refId: ch.id, title: `# ${ch.name}`, description: ch.purpose || ch.topic, site: "Channel" });
    } else if (c.kind === "drive") {
      const f = driveRows.find((r) => r.id === c.id);
      out.set(url, f ? { url, kind: "drive", refId: f.id, title: f.name, description: f.ownerName ? `Owner: ${f.ownerName}` : "", image: f.thumbnailLink, site: driveSite(f.mimeType), state: f.status } : { url, kind: "drive", refId: c.id, title: "Google Drive file", description: "Attach it from Drive to see its details.", site: "Google Drive" });
    } else {
      const e = extRows.find((r) => r.url === url);
      if (e?.ok && e.title) out.set(url, { url, kind: "external", title: e.title, description: e.description ?? "", image: e.image, site: e.site });
    }
  }
  return out;
}

export function driveSite(mime: string) {
  if (mime.includes("document")) return "Google Docs";
  if (mime.includes("spreadsheet")) return "Google Sheets";
  if (mime.includes("presentation")) return "Google Slides";
  if (mime.includes("folder")) return "Drive folder";
  return "Google Drive";
}

// ---------- Outside pages ----------

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|metadata\.google\.internal)/i;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

function meta(html: string, names: string[]) {
  for (const n of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, "i");
    const m = re.exec(html);
    if (m) return decode(m[1] ?? m[2] ?? "");
  }
  return null;
}

/** Fetches and caches previews for outside URLs that aren't cached yet (or are older than a day). Best effort. */
export async function fetchExternalPreviews(urls: string[], fetcher: typeof fetch = fetch) {
  const ext = urls.filter((u) => classifyLink(u)?.kind === "external");
  if (!ext.length) return 0;
  const d = await db();
  const cached = await d.select().from(linkPreviews).where(inArray(linkPreviews.url, ext));
  const fresh = new Set(cached.filter((c) => Date.now() - c.fetchedAt.getTime() < 86400_000).map((c) => c.url));
  let n = 0;
  for (const url of ext.filter((u) => !fresh.has(u))) {
    let row: typeof linkPreviews.$inferInsert = { url, kind: "external", ok: false, fetchedAt: new Date() };
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("scheme");
      if (PRIVATE_HOST.test(u.hostname)) throw new Error("private host");
      const r = await fetcher(url, { redirect: "follow", credentials: "omit", headers: { "User-Agent": "CuriocrateStudioLinkPreview/1.0", Accept: "text/html" }, signal: AbortSignal.timeout(3000) });
      if (r.ok && (r.headers.get("content-type") ?? "").includes("text/html")) {
        const html = (await r.text()).slice(0, 300_000);
        const title = meta(html, ["og:title", "twitter:title"]) ?? (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ? decode(/<title[^>]*>([^<]*)<\/title>/i.exec(html)![1]) : null);
        let image = meta(html, ["og:image", "twitter:image"]);
        if (image && !/^https:\/\//.test(image)) image = null;
        row = { ...row, ok: !!title, title: title?.slice(0, 200) ?? null, description: meta(html, ["og:description", "description", "twitter:description"])?.slice(0, 300) ?? null, image, site: meta(html, ["og:site_name"]) ?? u.hostname };
      }
    } catch {}
    await d.insert(linkPreviews).values(row).onConflictDoUpdate({ target: linkPreviews.url, set: row });
    n++;
  }
  return n;
}

export async function cachedPreview(url: string) {
  const d = await db();
  const [r] = await d.select().from(linkPreviews).where(eq(linkPreviews.url, url));
  return r ?? null;
}
