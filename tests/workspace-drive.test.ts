import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { adminUsers, driveFiles, googleConnections, kits, notifications } from "@/db/schema";
import { adminLogin, createAdmin, type CompanyAdmin } from "@/lib/auth/admin";
import { asRole } from "@/lib/auth/roles";
import {
  __setGoogleFetch,
  accessToken,
  attachFiles,
  connectWithCode,
  csvToSheet,
  disconnect,
  embedUrls,
  listAttachments,
  openToken,
  refreshFile,
  requestAccess,
  sealToken,
  startUpload,
} from "@/lib/google/drive";
import { sendMessage } from "@/lib/team/chat";
import nextConfig from "../next.config";
import { freshDb } from "./helpers/db";

// Phase 2 (docs/workspace/00-audit.md section 5): Google connection, attach and upload, open inside the workspace,
// "Open as Google Sheet", Studio-only headers. Google is a fake that answers like the real endpoints.

type Who = { adminId: string; id: string; role: ReturnType<typeof asRole>; email: string };
const p: Record<string, Who> = {};
const calls: { url: string; init?: RequestInit }[] = [];
let tokenN = 0;
const files: Record<string, { status: number; body?: object }> = {
  doc1234567890: { status: 200, body: { id: "doc1234567890", name: "Unit 3 plan", mimeType: "application/vnd.google-apps.document", webViewLink: "https://docs.google.com/document/d/doc1234567890/edit", thumbnailLink: "https://lh3.googleusercontent.com/t", modifiedTime: "2026-11-10T10:00:00Z", owners: [{ displayName: "Ana", emailAddress: "ana@curiocrate.org" }] } },
  gone1234567890: { status: 404 },
};

function fakeGoogle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  calls.push({ url, init });
  const j = (b: object, status = 200, headers: Record<string, string> = {}) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", ...headers } }));
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    const body = new URLSearchParams(String(init?.body));
    if (body.get("grant_type") === "authorization_code") {
      if (body.get("code") === "bad") return j({ error: "invalid_grant" }, 400);
      const idt = `x.${Buffer.from(JSON.stringify({ sub: "g-123", email: "ana@curiocrate.org", name: "Ana" })).toString("base64url")}.y`;
      return j({ access_token: `at-${++tokenN}`, expires_in: 3600, refresh_token: "rt-secret", scope: "openid email https://www.googleapis.com/auth/drive.file", id_token: idt });
    }
    if (body.get("refresh_token") === "rt-secret") return j({ access_token: `at-${++tokenN}`, expires_in: 3600 });
    return j({ error: "invalid_grant" }, 400);
  }
  if (url.startsWith("https://oauth2.googleapis.com/revoke")) return j({});
  const m = /\/drive\/v3\/files\/([\w-]+)\?/.exec(url);
  if (m && !url.includes("/upload/")) {
    const f = files[m[1]];
    return f ? j(f.body ?? { error: { code: f.status } }, f.status) : j({ error: { code: 404 } }, 404);
  }
  if (url.includes("/upload/drive/v3/files?uploadType=resumable")) return Promise.resolve(new Response(null, { status: 200, headers: { Location: "https://www.googleapis.com/upload/drive/v3/files?upload_id=xyz" } }));
  if (url.includes("/upload/drive/v3/files?uploadType=multipart")) {
    files.sheet123456789 = { status: 200, body: { id: "sheet123456789", name: "Sheet", mimeType: "application/vnd.google-apps.spreadsheet", webViewLink: "https://docs.google.com/spreadsheets/d/sheet123456789/edit" } };
    return j({ id: "sheet123456789", webViewLink: "https://docs.google.com/spreadsheets/d/sheet123456789/edit" });
  }
  return j({ error: "not faked" }, 500);
}

async function account(username: string): Promise<Who> {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.username, username));
  return { adminId: u.id, id: u.id, role: asRole(u.role), email: u.username };
}

beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = "cid";
  process.env.GOOGLE_CLIENT_SECRET = "csecret";
  __setGoogleFetch(fakeGoogle as typeof fetch);
  await freshDb();
  expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "d1")).ok).toBe(true);
  p.owner = await account("CurioCrateAdmin");
  for (const [k, role] of [["ana", "head_curriculum"], ["cy", "product"], ["vi", "viewer"]] as const) {
    expect(await createAdmin({ ...p.owner, name: "owner", username: p.owner.email, sessionId: "t" } as unknown as CompanyAdmin, { email: `${k}@curiocrate.org`, name: k, role, password: "correct horse battery staple" })).toMatchObject({ ok: true });
    p[k] = await account(`${k}@curiocrate.org`);
  }
});
afterAll(() => {
  __setGoogleFetch(null);
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
});

describe("Google connection", () => {
  it("seals tokens (AES-GCM) so the database never holds them in the clear", () => {
    const s = sealToken("rt-secret");
    expect(s).not.toContain("rt-secret");
    expect(openToken(s)).toBe("rt-secret");
    expect(() => openToken(s.slice(0, -2) + "AA")).toThrow();
  });

  it("connects, refreshes after expiry, and disconnects", async () => {
    expect(await connectWithCode(p.ana.adminId, "bad", "v")).toMatchObject({ ok: false });
    expect(await connectWithCode(p.ana.adminId, "good", "v")).toMatchObject({ ok: true, email: "ana@curiocrate.org" });
    const d = await db();
    const [c] = await d.select().from(googleConnections).where(eq(googleConnections.adminId, p.ana.adminId));
    expect(c.refreshTokenEnc).not.toContain("rt-secret");
    const t1 = await accessToken(p.ana.adminId);
    expect(t1).toBe("at-1");
    await d.update(googleConnections).set({ accessExpiresAt: new Date(Date.now() - 1000) }).where(eq(googleConnections.adminId, p.ana.adminId));
    expect(await accessToken(p.ana.adminId)).toBe("at-2");
    expect(await accessToken(p.cy.adminId)).toBeNull();
  });
});

describe("Drive files in the workspace", () => {
  it("attaches picked files to a kit with title, owner, modified time and thumbnail", async () => {
    const d = await db();
    const [k] = await d.select().from(kits).limit(1);
    expect(await attachFiles(p.vi, `kit:${k.id}`, ["doc1234567890"])).toMatchObject({ ok: false }); // viewers change nothing
    expect(await attachFiles(p.cy, `kit:${k.id}`, ["doc1234567890"])).toMatchObject({ ok: false, error: expect.stringContaining("Connect Google Drive") });
    const r = await attachFiles(p.ana, `lesson:${k.id}`, ["doc1234567890"]);
    expect(r.ok).toBe(false); // that id is a kit, not a lesson
    const ok = await attachFiles({ ...p.ana, role: "admin" }, `kit:${k.id}`, ["doc1234567890"]);
    expect(ok).toMatchObject({ ok: true });
    const list = await listAttachments(p.vi, `kit:${k.id}`);
    expect(list.ok && list.files[0]).toMatchObject({ name: "Unit 3 plan", ownerName: "Ana", thumbnailLink: "https://lh3.googleusercontent.com/t", status: "ok" });
    expect(list.ok && list.files[0].modifiedTime).toBe("2026-11-10T10:00:00.000Z");
  });

  it("files attached to a message show on the message; missing files get the request-access state", async () => {
    const m = await sendMessage(p.ana, { channel: "curriculum", body: "draft" });
    if (!m.ok) throw new Error();
    const r = await attachFiles(p.ana, `message:${m.message.id}`, ["doc1234567890", "gone1234567890"]);
    expect(r.ok && r.files.map((f) => f.name)).toEqual(["Unit 3 plan"]);
    expect((await refreshFile(p.ana.adminId, "gone1234567890"))?.status).toBe("missing");
    files.doc1234567890 = { status: 403 };
    const d = await db();
    await d.update(driveFiles).set({ fetchedAt: new Date(0) }).where(eq(driveFiles.id, "doc1234567890"));
    const list = await listAttachments(p.cy, `message:${m.message.id}`);
    expect(list.ok && list.files[0].status).toBe("no_access");
    const req = await requestAccess(p.cy, "doc1234567890");
    expect(req).toMatchObject({ ok: true, notified: 1 });
    const n = await d.select().from(notifications).where(eq(notifications.recipientId, p.ana.adminId));
    expect(n.some((x) => x.kind === "access_request")).toBe(true);
  });

  it("cached cards still render when Google is unreachable, marked stale", async () => {
    __setGoogleFetch((async (u: RequestInfo | URL, i?: RequestInit) => (String(u).includes("/drive/v3/files/") ? Promise.reject(new Error("offline")) : fakeGoogle(u, i))) as typeof fetch);
    const d = await db();
    const [k] = await d.select().from(kits).limit(1);
    await d.update(driveFiles).set({ fetchedAt: new Date(0), status: "ok" }).where(eq(driveFiles.id, "doc1234567890"));
    const list = await listAttachments(p.vi, `kit:${k.id}`);
    expect(list.ok && list.files[0]).toMatchObject({ name: "Unit 3 plan", stale: true });
    __setGoogleFetch(fakeGoogle as typeof fetch);
  });

  it("starts a resumable upload in the chosen folder with the browser's origin", async () => {
    const r = await startUpload(p.ana, { name: "photo.jpg", mimeType: "image/jpeg", size: 1234, folderId: "folder1234567", origin: "https://studio.curiocrate.org" });
    expect(r).toMatchObject({ ok: true, uploadUrl: expect.stringContaining("upload_id") });
    const call = calls.filter((c) => c.url.includes("uploadType=resumable")).pop()!;
    expect((call.init?.headers as Record<string, string>).Origin).toBe("https://studio.curiocrate.org");
    expect(JSON.parse(String(call.init?.body))).toEqual({ name: "photo.jpg", parents: ["folder1234567"] });
  });

  it("Open as Google Sheet uploads the same CSV rows, converted to a Sheet", async () => {
    const csv = '"part","qty"\r\n"magnet","2"';
    const r = await csvToSheet(p.ana, "Kit parts", csv);
    expect(r).toMatchObject({ ok: true, id: "sheet123456789" });
    const call = calls.filter((c) => c.url.includes("uploadType=multipart")).pop()!;
    expect(String(call.init?.body)).toContain('"mimeType":"application/vnd.google-apps.spreadsheet"');
    expect(String(call.init?.body)).toContain(csv);
  });

  it("embed URLs: live preview plus the editor", () => {
    expect(embedUrls({ id: "abc1234567", mimeType: "application/vnd.google-apps.spreadsheet", webViewLink: null })).toMatchObject({ preview: "https://docs.google.com/spreadsheets/d/abc1234567/preview" });
    expect(embedUrls({ id: "abc1234567", mimeType: "application/pdf", webViewLink: null }).edit).toBeNull();
  });

  it("disconnect forgets the tokens", async () => {
    await disconnect(p.ana.adminId);
    expect(await accessToken(p.ana.adminId)).toBeNull();
    expect(calls.some((c) => c.url.startsWith("https://oauth2.googleapis.com/revoke"))).toBe(true);
  });
});

describe("headers", () => {
  it("teacher and student pages keep today's policy; Studio gets Google and huddle permissions", async () => {
    const rules = await nextConfig.headers!();
    const site = rules.find((r) => r.source.startsWith("/((?!api/lesson-pkg"))!;
    expect(site.headers.find((h) => h.key === "Permissions-Policy")?.value).toBe("camera=(), microphone=(), geolocation=(), interest-cohort=()");
    const siteCsp = site.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(siteCsp).not.toContain("docs.google.com");
    expect(siteCsp).not.toContain("livekit");
    const studio = rules.find((r) => r.source === "/admin/:path*")!;
    expect(studio.headers.find((h) => h.key === "Permissions-Policy")?.value).toContain("camera=(self)");
    const csp = studio.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("frame-src 'self'");
    expect(csp).toContain("https://docs.google.com");
    expect(csp).toContain("https://apis.google.com");
    expect(csp).toContain("wss://*.livekit.cloud");
  });
});
