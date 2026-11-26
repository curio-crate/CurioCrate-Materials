import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, chatMessages, contentItems, driveAttachments, driveFiles, googleConnections, kits, tasks } from "@/db/schema";
import { can, canEdit } from "../auth/roles";
import { env } from "../env";
import { canRead } from "../team/channels";
import { driveCardDTO, emitMessage, type DriveCardDTO } from "../team/chat";
import { notify } from "../team/notify";
import type { TeamActor } from "../team/tasks";
import { brand } from "@/config/brand";

// Google Drive inside the workspace (Phase 2, docs/workspace/oauth-google.md). Each Studio account connects its own
// Google account with the drive.file scope: the app sees only files the person picks in the Google Picker or uploads
// through Studio. Refresh tokens are encrypted (AES-256-GCM, key derived from SESSION_SECRET); access tokens are
// refreshed on the server and handed to the browser only for the Picker and direct uploads. We store Drive metadata
// (name, owner, modified time, thumbnail), never the file's bytes.

export const DRIVE_SCOPES = ["openid", "email", "profile", "https://www.googleapis.com/auth/drive.file"];
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com";
const FIELDS = "id,name,mimeType,iconLink,thumbnailLink,webViewLink,modifiedTime,owners(displayName,emailAddress)";

export const driveConfigured = () => !!(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
export const pickerConfig = () => ({ apiKey: process.env.GOOGLE_API_KEY?.trim() ?? "", appId: process.env.GOOGLE_PROJECT_NUMBER?.trim() ?? "", clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? "" });

let fetcher: typeof fetch = (...a) => fetch(...a);
/** Tests replace Google with a fake. */
export function __setGoogleFetch(f: typeof fetch | null) {
  fetcher = f ?? ((...a) => fetch(...a));
}

// ---------- Token encryption ----------

const encKey = () => createHash("sha256").update(`drive-tokens:${env.sessionSecret()}`).digest();

export function sealToken(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}

export function openToken(sealed: string) {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("bad token");
  const dc = createDecipheriv("aes-256-gcm", encKey(), Buffer.from(iv, "base64url"));
  dc.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([dc.update(Buffer.from(body, "base64url")), dc.final()]).toString("utf8");
}

// ---------- Connecting ----------

export function redirectUri(origin = env.studioUrl()) {
  return `${origin.replace(/\/$/, "")}/api/admin/google/callback`;
}

export function authorizeUrl(state: string, challenge: string, loginHint?: string | null, origin?: string) {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(loginHint ? { login_hint: loginHint } : {}),
  }).toString();
  return u.toString();
}

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; scope?: string; id_token?: string; error?: string; error_description?: string };

/** Finishes the OAuth flow: exchanges the code, reads who signed in, and stores the connection. */
export async function connectWithCode(adminId: string, code: string, verifier: string, origin?: string) {
  const r = await fetcher(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!.trim(), client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(), redirect_uri: redirectUri(origin), grant_type: "authorization_code", code_verifier: verifier }),
  });
  const t = (await r.json().catch(() => ({}))) as TokenResponse;
  if (!r.ok || !t.access_token) return { ok: false as const, error: t.error_description ?? "Google didn't accept the sign-in. Try again." };
  if (!t.refresh_token) return { ok: false as const, error: `Google didn't return offline access. Remove ${brand.studioName} from your Google account's third-party access and connect again.` };
  if (!(t.scope ?? "").includes("drive.file")) return { ok: false as const, error: "Drive access wasn't granted. Connect again and tick “See, edit, create and delete only the specific Google Drive files you use with this app”." };
  // The id_token came straight from Google's token endpoint over TLS, so its claims can be read without re-verifying.
  let sub = "";
  let email = "";
  let name = "";
  try {
    const claims = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: string; email?: string; name?: string };
    sub = claims.sub ?? "";
    email = claims.email ?? "";
    name = claims.name ?? "";
  } catch {}
  const d = await db();
  const row = { adminId, googleSub: sub, email, name, refreshTokenEnc: sealToken(t.refresh_token), accessToken: sealToken(t.access_token), accessExpiresAt: new Date(Date.now() + (t.expires_in - 60) * 1000), scope: t.scope ?? "", connectedAt: new Date() };
  await d.insert(googleConnections).values(row).onConflictDoUpdate({ target: googleConnections.adminId, set: row });
  return { ok: true as const, email };
}

export async function connectionOf(adminId: string) {
  const d = await db();
  const [c] = await d.select().from(googleConnections).where(eq(googleConnections.adminId, adminId));
  return c ?? null;
}

export async function connectionStatus(adminId: string) {
  const c = await connectionOf(adminId);
  return c ? { connected: true as const, email: c.email, name: c.name, folderId: c.folderId, folderName: c.folderName, connectedAt: c.connectedAt.toISOString() } : { connected: false as const };
}

/** A valid access token for this person (refreshed when it is about to expire), or null when not connected. */
export async function accessToken(adminId: string): Promise<string | null> {
  const c = await connectionOf(adminId);
  if (!c) return null;
  if (c.accessToken && c.accessExpiresAt && c.accessExpiresAt.getTime() > Date.now() + 30_000) {
    try {
      return openToken(c.accessToken);
    } catch {}
  }
  const r = await fetcher(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID?.trim() ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "", refresh_token: openToken(c.refreshTokenEnc), grant_type: "refresh_token" }),
  });
  const t = (await r.json().catch(() => ({}))) as TokenResponse;
  const d = await db();
  if (!r.ok || !t.access_token) {
    // Revoked or expired for good: forget the connection so the UI asks to connect again.
    if (t.error === "invalid_grant") await d.delete(googleConnections).where(eq(googleConnections.adminId, adminId));
    return null;
  }
  await d.update(googleConnections).set({ accessToken: sealToken(t.access_token), accessExpiresAt: new Date(Date.now() + (t.expires_in - 60) * 1000) }).where(eq(googleConnections.adminId, adminId));
  return t.access_token;
}

export async function disconnect(adminId: string) {
  const c = await connectionOf(adminId);
  if (!c) return { ok: true as const };
  try {
    await fetcher(`${REVOKE_URL}?token=${encodeURIComponent(openToken(c.refreshTokenEnc))}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  } catch {}
  const d = await db();
  await d.delete(googleConnections).where(eq(googleConnections.adminId, adminId));
  return { ok: true as const };
}

export async function setFolder(adminId: string, folderId: string | null, folderName: string | null) {
  if (folderId && !/^[\w-]{10,}$/.test(folderId)) return { ok: false as const, error: "That isn't a Drive folder." };
  const d = await db();
  await d.update(googleConnections).set({ folderId, folderName: folderName?.slice(0, 200) ?? null }).where(eq(googleConnections.adminId, adminId));
  return { ok: true as const };
}

// ---------- Files ----------

type GFile = { id: string; name: string; mimeType: string; iconLink?: string; thumbnailLink?: string; webViewLink?: string; modifiedTime?: string; owners?: { displayName?: string; emailAddress?: string }[] };

const validId = (id: string) => /^[\w-]{10,200}$/.test(id);

/** Fetches a file's metadata with this person's token and caches it. 403/404 mark it as no access / missing. */
export async function refreshFile(adminId: string, fileId: string) {
  if (!validId(fileId)) return null;
  const token = await accessToken(adminId);
  const d = await db();
  if (!token) {
    const [cached] = await d.select().from(driveFiles).where(eq(driveFiles.id, fileId));
    return cached ?? null;
  }
  let res: Response;
  try {
    res = await fetcher(`${API}/drive/v3/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(FIELDS)}&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
  } catch {
    const [cached] = await d.select().from(driveFiles).where(eq(driveFiles.id, fileId));
    return cached ?? null; // Google unreachable: the cached card (marked stale) is shown
  }
  if (res.status === 403 || res.status === 404) {
    const status = res.status === 403 ? "no_access" : "missing";
    const [row] = await d
      .insert(driveFiles)
      .values({ id: fileId, name: "Google Drive file", status, fetchedAt: new Date() })
      .onConflictDoUpdate({ target: driveFiles.id, set: { status, fetchedAt: new Date() } })
      .returning();
    return row;
  }
  if (!res.ok) {
    const [cached] = await d.select().from(driveFiles).where(eq(driveFiles.id, fileId));
    return cached ?? null;
  }
  const f = (await res.json()) as GFile;
  const row = {
    id: f.id,
    name: f.name.slice(0, 300),
    mimeType: f.mimeType,
    iconLink: f.iconLink ?? null,
    thumbnailLink: f.thumbnailLink ?? null,
    webViewLink: f.webViewLink ?? null,
    ownerName: f.owners?.[0]?.displayName ?? null,
    ownerEmail: f.owners?.[0]?.emailAddress ?? null,
    modifiedTime: f.modifiedTime ? new Date(f.modifiedTime) : null,
    status: "ok",
    fetchedAt: new Date(),
  };
  const [saved] = await d.insert(driveFiles).values(row).onConflictDoUpdate({ target: driveFiles.id, set: row }).returning();
  return saved;
}

// ---------- Where files can be attached ----------

export type Target = { kind: "message" | "kit" | "lesson" | "task" | "channel"; id: string };

export function parseTarget(s: string): Target | null {
  const m = /^(message|kit|lesson|task|channel):([\w:.-]{1,120})$/.exec(s);
  return m ? { kind: m[1] as Target["kind"], id: m[2] } : null;
}
const targetKey = (t: Target) => `${t.kind}:${t.id}`;

async function canSeeTarget(actor: TeamActor, t: Target) {
  const d = await db();
  if (t.kind === "message") {
    const [m] = await d.select({ channel: chatMessages.channel }).from(chatMessages).where(eq(chatMessages.id, t.id));
    return !!m && (await canRead(actor.adminId, m.channel));
  }
  if (t.kind === "channel") return canRead(actor.adminId, t.id);
  if (t.kind === "kit") return can(actor.role, "kits") || can(actor.role, "library") || actor.role === "viewer";
  if (t.kind === "lesson") return can(actor.role, "lessons") || actor.role === "viewer";
  return true; // to-dos: the page itself filters by department
}

async function canChangeTarget(actor: TeamActor, t: Target) {
  if (!canEdit(actor.role)) return false;
  const d = await db();
  if (t.kind === "message") {
    const [m] = await d.select({ channel: chatMessages.channel, senderId: chatMessages.senderId }).from(chatMessages).where(eq(chatMessages.id, t.id));
    return !!m && m.senderId === actor.adminId;
  }
  if (t.kind === "channel") return canRead(actor.adminId, t.id);
  if (t.kind === "kit") {
    const [k] = await d.select({ id: kits.id }).from(kits).where(eq(kits.id, t.id));
    return !!k && (can(actor.role, "kits") || can(actor.role, "library"));
  }
  if (t.kind === "lesson") {
    const [l] = await d.select({ id: contentItems.id }).from(contentItems).where(eq(contentItems.id, t.id));
    return !!l && can(actor.role, "lessons");
  }
  const [task] = await d.select({ a: tasks.assigneeId, b: tasks.assignedById }).from(tasks).where(eq(tasks.id, t.id));
  return !!task && (task.a === actor.adminId || task.b === actor.adminId || actor.role === "admin");
}

/** Attaches Drive files (picked in the Picker or just uploaded) to a place in the workspace. */
export async function attachFiles(actor: TeamActor, target: string, fileIds: string[]) {
  const t = parseTarget(target);
  if (!t || !(await canChangeTarget(actor, t))) return { ok: false as const, error: "You can't attach files there." };
  const ids = [...new Set(fileIds.filter(validId))].slice(0, 20);
  if (!ids.length) return { ok: false as const, error: "Pick a file." };
  if (!(await accessToken(actor.adminId))) return { ok: false as const, error: "Connect Google Drive first (My account → Google Drive)." };
  const d = await db();
  const cards: DriveCardDTO[] = [];
  for (const id of ids) {
    const f = await refreshFile(actor.adminId, id);
    if (!f || f.status !== "ok") continue;
    await d.insert(driveAttachments).values({ fileId: f.id, target: targetKey(t), attachedById: actor.adminId }).onConflictDoNothing();
    cards.push(driveCardDTO(f, actor.adminId));
  }
  if (!cards.length) return { ok: false as const, error: "Google didn't let Studio read those files. Pick them again in the Drive picker." };
  if (t.kind === "message") await emitMessage(t.id);
  return { ok: true as const, files: cards };
}

export async function detachFile(actor: TeamActor, target: string, fileId: string) {
  const t = parseTarget(target);
  if (!t || !(await canChangeTarget(actor, t))) return { ok: false as const, error: "You can't change files there." };
  const d = await db();
  await d.delete(driveAttachments).where(and(eq(driveAttachments.target, targetKey(t)), eq(driveAttachments.fileId, fileId)));
  if (t.kind === "message") await emitMessage(t.id);
  return { ok: true as const };
}

/** Drive files attached to a place, refreshed (with the viewer's own token, then the attacher's) when the cache is old. */
export async function listAttachments(actor: TeamActor, target: string) {
  const t = parseTarget(target);
  if (!t || !(await canSeeTarget(actor, t))) return { ok: false as const, error: "Not found." };
  const d = await db();
  const rows = await d.select({ a: driveAttachments, f: driveFiles }).from(driveAttachments).innerJoin(driveFiles, eq(driveFiles.id, driveAttachments.fileId)).where(eq(driveAttachments.target, targetKey(t))).orderBy(asc(driveAttachments.createdAt));
  const out: DriveCardDTO[] = [];
  for (const r of rows) {
    let f = r.f;
    if (Date.now() - f.fetchedAt.getTime() > 5 * 60_000 && r.a.attachedById) f = (await refreshFile(r.a.attachedById, f.id)) ?? f;
    out.push(driveCardDTO(f, r.a.attachedById));
  }
  return { ok: true as const, files: out, canChange: await canChangeTarget(actor, t) };
}

/** "Request access": tells whoever attached the file that this person needs it shared with them. */
export async function requestAccess(actor: TeamActor, fileId: string) {
  const d = await db();
  const rows = await d.select({ a: driveAttachments, f: driveFiles }).from(driveAttachments).innerJoin(driveFiles, eq(driveFiles.id, driveAttachments.fileId)).where(eq(driveAttachments.fileId, fileId));
  if (!rows.length) return { ok: false as const, error: "File not found." };
  const visible = [];
  for (const r of rows) if (await canSeeTarget(actor, parseTarget(r.a.target)!)) visible.push(r);
  if (!visible.length) return { ok: false as const, error: "File not found." };
  const [me] = await d.select({ name: adminUsers.name, email: adminUsers.email }).from(adminUsers).where(eq(adminUsers.id, actor.adminId));
  const owners = [...new Set(visible.map((r) => r.a.attachedById).filter((x): x is string => !!x && x !== actor.adminId))];
  await notify(owners, { kind: "access_request", title: `${me?.name ?? "A teammate"} asked for access to “${visible[0].f.name}”`, body: `Share it in Google Drive with ${me?.email ?? "them"}.`, link: `/admin/drive/${fileId}` });
  return { ok: true as const, notified: owners.length, openUrl: `https://drive.google.com/file/d/${fileId}/view` };
}

export async function fileCard(actor: TeamActor, fileId: string) {
  if (!validId(fileId)) return null;
  const d = await db();
  const rows = await d.select({ a: driveAttachments, f: driveFiles }).from(driveAttachments).innerJoin(driveFiles, eq(driveFiles.id, driveAttachments.fileId)).where(eq(driveAttachments.fileId, fileId));
  for (const r of rows) if (await canSeeTarget(actor, parseTarget(r.a.target)!)) return { card: driveCardDTO(r.f, r.a.attachedById), targets: rows.map((x) => x.a.target) };
  // Not attached anywhere: only someone whose own Drive connection can read it sees it.
  const f = await refreshFile(actor.adminId, fileId);
  return f && f.status === "ok" && (await connectionOf(actor.adminId)) ? { card: driveCardDTO(f, actor.adminId), targets: [] } : null;
}

// ---------- Uploading and creating ----------

/**
 * Starts a resumable upload into the person's chosen folder. The browser then PUTs the file straight to Google
 * (the session is opened with the browser's Origin, so Google allows the cross-origin PUT). Returns the upload URL.
 */
export async function startUpload(actor: TeamActor, input: { name: string; mimeType: string; size: number; folderId?: string | null; origin: string }) {
  const token = await accessToken(actor.adminId);
  if (!token) return { ok: false as const, error: "Connect Google Drive first (My account → Google Drive)." };
  const name = String(input.name ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 250);
  if (!name || !(input.size > 0) || input.size > 5 * 1024 ** 3) return { ok: false as const, error: "Choose a file (up to 5 GB)." };
  const c = await connectionOf(actor.adminId);
  const folder = input.folderId && validId(input.folderId) ? input.folderId : c?.folderId;
  const r = await fetcher(`${API}/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=${encodeURIComponent(FIELDS)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": input.mimeType || "application/octet-stream", "X-Upload-Content-Length": String(input.size), Origin: input.origin },
    body: JSON.stringify({ name, ...(folder ? { parents: [folder] } : {}) }),
  });
  const url = r.headers.get("location");
  if (!r.ok || !url) return { ok: false as const, error: r.status === 404 ? "The chosen Drive folder can't be found. Choose another folder." : "Google Drive refused the upload. Try again." };
  return { ok: true as const, uploadUrl: url, folderName: folder === c?.folderId ? c?.folderName ?? null : null };
}

/** Creates a Google Sheet from CSV in the person's Drive ("Open as Google Sheet"). */
export async function csvToSheet(actor: TeamActor, title: string, csv: string) {
  const token = await accessToken(actor.adminId);
  if (!token) return { ok: false as const, error: "Connect Google Drive first (My account → Google Drive)." };
  const c = await connectionOf(actor.adminId);
  const boundary = `cc${randomBytes(8).toString("hex")}`;
  const meta = { name: title.slice(0, 200), mimeType: "application/vnd.google-apps.spreadsheet", ...(c?.folderId ? { parents: [c.folderId] } : {}) };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: text/csv; charset=UTF-8\r\n\r\n${csv}\r\n--${boundary}--`;
  const r = await fetcher(`${API}/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=${encodeURIComponent(FIELDS)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!r.ok) return { ok: false as const, error: "Google Drive couldn't create the sheet." };
  const f = (await r.json()) as GFile;
  const saved = await refreshFile(actor.adminId, f.id);
  return { ok: true as const, id: f.id, url: f.webViewLink ?? `https://docs.google.com/spreadsheets/d/${f.id}/edit`, file: saved };
}

/** URLs for showing a file inside the workspace: Google's live preview, and its editor. */
export function embedUrls(f: { id: string; mimeType: string; webViewLink: string | null }) {
  const kind = f.mimeType.includes("document") ? "document" : f.mimeType.includes("spreadsheet") ? "spreadsheets" : f.mimeType.includes("presentation") ? "presentation" : null;
  if (kind) return { preview: `https://docs.google.com/${kind}/d/${f.id}/preview`, edit: `https://docs.google.com/${kind}/d/${f.id}/edit?usp=embed_googleplus&rm=embedded`, open: `https://docs.google.com/${kind}/d/${f.id}/edit` };
  return { preview: `https://drive.google.com/file/d/${f.id}/preview`, edit: null, open: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view` };
}

export async function filesById(ids: string[]) {
  if (!ids.length) return [];
  const d = await db();
  return d.select().from(driveFiles).where(inArray(driveFiles.id, ids));
}
