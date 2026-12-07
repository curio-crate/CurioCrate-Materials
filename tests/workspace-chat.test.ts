import { eq } from "drizzle-orm";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { adminUsers, notifications, notifyPrefs, presence, scheduledMessages } from "@/db/schema";
import { adminLogin, createAdmin, type CompanyAdmin } from "@/lib/auth/admin";
import { asRole } from "@/lib/auth/roles";
import { putObject } from "@/lib/storage";
import { createChannel } from "@/lib/team/channels";
import {
  addBookmark,
  channelMessages,
  editMessage,
  listBookmarks,
  listPins,
  listSaved,
  messageHistory,
  newChatKey,
  sendMessage,
  setChannelSetting,
  threadMessages,
  toggleReaction,
  togglePin,
  toggleSaved,
  unreadByChannel,
  deleteMessage,
} from "@/lib/team/chat";
import { classifyLink, driveFileId, resolveCards } from "@/lib/team/linkcards";
import { extractMentions, extractUrls, parseInline, parseMarkdown, plainText } from "@/lib/team/markdown";
import { huddleConfigured, joinHuddle } from "@/lib/team/huddles";
import { __setPushTransport, inQuietHours, pushRecipients } from "@/lib/team/push";
import { buildDigest, createReminder, deliverDue, digestDue, scheduleMessage, setNotifyPrefs } from "@/lib/team/schedule";
import { parseQuery, quickSwitch, searchMessages } from "@/lib/team/search";
import { setPresence } from "@/lib/team/presence";
import { mentionToken } from "@/lib/team/markdown";
import { createGroup } from "@/lib/team/groups";
import { freshDb } from "./helpers/db";

// Phase 1c-1g (docs/workspace/00-audit.md section 5): messages (threads, edits, reactions, pins, saved, bookmarks,
// files, rich text, mentions, link cards), unread and activity, search, scheduling, reminders, push, digests, huddles.

type Who = { adminId: string; id: string; role: ReturnType<typeof asRole>; email: string; name: string };
const p: Record<string, Who> = {};
const outbox = path.join(os.tmpdir(), `cc-outbox-${Date.now()}`);

async function account(username: string): Promise<Who> {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.username, username));
  return { adminId: u.id, id: u.id, role: asRole(u.role), email: u.username, name: u.name };
}
const notes = async (who: Who, kind?: string) => {
  const d = await db();
  const rows = await d.select().from(notifications).where(eq(notifications.recipientId, who.adminId));
  return kind ? rows.filter((r) => r.kind === kind) : rows;
};

beforeAll(async () => {
  process.env.EMAIL_OUTBOX_DIR = outbox;
  await freshDb();
  expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "c1")).ok).toBe(true);
  p.owner = await account("CurioCrateAdmin");
  const add = async (key: string, role: string) => {
    const email = `${key}@curiocrate.org`;
    expect(await createAdmin({ ...p.owner, username: p.owner.email, sessionId: "test" } as CompanyAdmin, { email, name: key, role, password: "correct horse battery staple" })).toMatchObject({ ok: true });
    p[key] = await account(email);
  };
  await add("ana", "head_curriculum");
  await add("ben", "director_curriculum");
  await add("cy", "product");
  await add("vi", "viewer");
});

afterAll(async () => {
  __setPushTransport(null);
  await fs.rm(outbox, { recursive: true, force: true });
});

describe("rich text", () => {
  it("parses every mark into tokens and never produces HTML", () => {
    const b = parseMarkdown("**bold** _it_ ~gone~ `x<y>` [site](https://a.example) https://b.example/x.\n> quote\n- one\n- two\n1. first\n```js\n<script>alert(1)</script>\n```");
    expect(b.map((x) => x.t)).toEqual(["p", "quote", "ul", "ol", "code"]);
    const p0 = b[0] as { t: "p"; c: { t: string }[] };
    expect(p0.c.map((x) => x.t)).toEqual(expect.arrayContaining(["bold", "em", "strike", "code", "link"]));
    expect((b[4] as { v: string }).v).toBe("<script>alert(1)</script>"); // kept as text inside a code block
    expect(JSON.stringify(parseInline("<b>hi</b><img src=x onerror=alert(1)>"))).toBe(JSON.stringify([{ t: "text", v: "<b>hi</b><img src=x onerror=alert(1)>" }]));
    expect(parseInline("[x](javascript:alert(1))").some((x) => x.t === "link")).toBe(false);
    expect(plainText("**a** `b`")).toBe("a b");
  });

  it("finds mentions and links", () => {
    const id = "0b0e7e8a-1111-4222-8333-944445555666";
    expect(extractMentions(`hi ${mentionToken(id)} @here @kit-team and @channel`)).toEqual([
      { kind: "user", id, handle: undefined },
      { kind: "here", id: undefined, handle: undefined },
      { kind: "group", id: undefined, handle: "kit-team" },
      { kind: "channel", id: undefined, handle: undefined },
    ]);
    expect(extractMentions("mail me at a@b.com")).toEqual([]);
    expect(extractUrls("see https://x.example/a, and [b](/admin/kits/1)")).toEqual(["https://x.example/a", "/admin/kits/1"]);
  });
});

describe("messages", () => {
  it("threads: replies live in the thread, the root counts them, followers hear about new replies", async () => {
    const root = await sendMessage(p.ana, { channel: "curriculum", body: "Plan for unit 3?" });
    expect(root.ok).toBe(true);
    if (!root.ok) return;
    const r1 = await sendMessage(p.ben, { channel: "curriculum", body: "Draft is in Drive", parentId: root.message.id });
    expect(r1.ok).toBe(true);
    expect(await sendMessage(p.ben, { channel: "production", body: "wrong channel", parentId: root.message.id })).toMatchObject({ ok: false });
    const list = await channelMessages(p.cy, "curriculum");
    expect(list.ok && list.messages.find((m) => m.id === root.message.id)?.replyCount).toBe(1);
    expect(list.ok && list.messages.some((m) => m.parentId)).toBe(false);
    const t = await threadMessages(p.cy, root.message.id);
    expect(t.ok && t.replies.map((r) => r.body)).toEqual(["Draft is in Drive"]);
    expect((await notes(p.ana, "reply")).length).toBe(1);
    // A second reply notifies the root's author and the first replier, not the sender.
    await sendMessage(p.cy, { channel: "curriculum", body: "Looks good", parentId: root.message.id });
    expect((await notes(p.ana, "reply")).length).toBe(2);
    expect((await notes(p.ben, "reply")).length).toBe(1);
    // Thread replies don't count as channel unread.
    const before = (await unreadByChannel(p.owner.adminId)).curriculum ?? 0;
    await sendMessage(p.ben, { channel: "curriculum", body: "one more", parentId: root.message.id });
    expect((await unreadByChannel(p.owner.adminId)).curriculum ?? 0).toBe(before);
  });

  it("edits keep history; only the sender edits; admins see a deleted message's history", async () => {
    const m = await sendMessage(p.ben, { channel: "curriculum", body: "frist draft" });
    if (!m.ok) throw new Error();
    expect(await editMessage(p.ana, m.message.id, "hijack")).toMatchObject({ ok: false });
    expect(await editMessage(p.ben, m.message.id, "first draft")).toMatchObject({ ok: true });
    const h = await messageHistory(p.cy, m.message.id);
    expect(h.ok && h.current.body).toBe("first draft");
    expect(h.ok && h.versions.map((v) => v.body)).toEqual(["frist draft"]);
    const list = await channelMessages(p.cy, "curriculum");
    expect(list.ok && list.messages.find((x) => x.id === m.message.id)?.editedAt).toBeTruthy();
    await deleteMessage(p.ben, m.message.id);
    expect(await messageHistory(p.cy, m.message.id)).toMatchObject({ ok: false });
    const adminView = await messageHistory(p.owner, m.message.id);
    expect(adminView.ok && adminView.current.deletedAt).toBeTruthy();
    expect(adminView.ok && adminView.current.body).toBe("first draft");
  });

  it("reactions toggle and notify the author; viewers can react but not pin", async () => {
    const m = await sendMessage(p.ana, { channel: "all", body: "Kits shipped!" });
    if (!m.ok) throw new Error();
    expect(await toggleReaction(p.vi, m.message.id, "🎉")).toMatchObject({ ok: true, added: true });
    expect(await toggleReaction(p.ben, m.message.id, "🎉")).toMatchObject({ ok: true, added: true });
    expect(await toggleReaction(p.ben, m.message.id, "🎉")).toMatchObject({ ok: true, added: false });
    expect(await toggleReaction(p.ben, m.message.id, "<img>")).toMatchObject({ ok: false });
    const list = await channelMessages(p.cy, "all");
    expect(list.ok && list.messages.find((x) => x.id === m.message.id)?.reactions).toEqual([{ emoji: "🎉", ids: [p.vi.adminId] }]);
    expect((await notes(p.ana, "reaction")).length).toBe(2);
    expect(await togglePin(p.vi, m.message.id)).toMatchObject({ ok: false });
    expect(await togglePin(p.ben, m.message.id)).toMatchObject({ ok: true, pinned: true });
    const pins = await listPins(p.cy, "all");
    expect(pins.ok && pins.messages.map((x) => x.id)).toEqual([m.message.id]);
  });

  it("saved items are private to each person and drop messages they can no longer read", async () => {
    const priv = await createChannel(p.ana, { name: "secret-proj", kind: "private", memberIds: [p.ben.adminId] });
    if (!priv.ok) throw new Error();
    const m = await sendMessage(p.ana, { channel: priv.id, body: "classified" });
    const pub = await sendMessage(p.ana, { channel: "all", body: "public note" });
    if (!m.ok || !pub.ok) throw new Error();
    expect(await toggleSaved(p.ben, m.message.id)).toMatchObject({ saved: true });
    expect(await toggleSaved(p.cy, m.message.id)).toMatchObject({ ok: false }); // not a member
    expect(await toggleSaved(p.cy, pub.message.id)).toMatchObject({ saved: true });
    const ben = await listSaved(p.ben);
    expect(ben.ok && ben.messages.map((x) => x.body)).toEqual(["classified"]);
    const cy = await listSaved(p.cy);
    expect(cy.ok && cy.messages.map((x) => x.body)).toEqual(["public note"]);
  });

  it("bookmarks take https or workspace links only", async () => {
    expect(await addBookmark(p.vi, "production", { title: "x", url: "https://x.example" })).toMatchObject({ ok: false });
    expect(await addBookmark(p.cy, "production", { title: "x", url: "javascript:alert(1)" })).toMatchObject({ ok: false });
    expect(await addBookmark(p.cy, "production", { title: "Supplier sheet", url: "https://docs.google.com/spreadsheets/d/abcdefghijklmnop/edit" })).toMatchObject({ ok: true });
    const b = await listBookmarks(p.ben, "production");
    expect(b.ok && b.bookmarks.map((x) => [x.title, x.card?.kind])).toEqual([["Supplier sheet", "drive"]]);
  });

  it("several files on one message", async () => {
    const a = newChatKey("a.pdf");
    const b = newChatKey("b.txt");
    await putObject(a, new TextEncoder().encode("%PDF-1.4"), "application/pdf");
    await putObject(b, new TextEncoder().encode("hello"), "text/plain");
    const m = await sendMessage(p.cy, { channel: "production", body: "two files", files: [{ key: a, name: "a.pdf" }, { key: b, name: "b.txt" }] });
    expect(m.ok && m.message.files.map((f) => f.name)).toEqual(["a.pdf", "b.txt"]);
    expect(m.ok && m.message.file?.name).toBe("a.pdf");
  });
});

describe("mentions and activity", () => {
  it("@person, @group, @channel and @here notify the right people; muted people are skipped", async () => {
    const g = await createGroup(p.owner, { handle: "kit-team", name: "Kit team", memberIds: [p.cy.adminId, p.ben.adminId] });
    expect(g.ok).toBe(true);
    const before = { ana: (await notes(p.ana, "mention")).length, ben: (await notes(p.ben, "mention")).length, cy: (await notes(p.cy, "mention")).length };
    await sendMessage(p.owner, { channel: "production", body: `${mentionToken(p.ana.adminId)} please check` });
    expect((await notes(p.ana, "mention")).length).toBe(before.ana + 1);
    await sendMessage(p.owner, { channel: "production", body: "@kit-team standup" });
    expect((await notes(p.cy, "mention")).length).toBe(before.cy + 1);
    expect((await notes(p.ben, "mention")).length).toBe(before.ben + 1);
    // ben mutes #production: @channel no longer reaches him.
    await setChannelSetting(p.ben, "production", { level: "nothing" });
    await sendMessage(p.owner, { channel: "production", body: "@channel heads up" });
    expect((await notes(p.ben, "mention")).length).toBe(before.ben + 1);
    expect((await notes(p.cy, "mention")).length).toBe(before.cy + 2);
    // and #production drops out of his unread badges.
    expect((await unreadByChannel(p.ben.adminId)).production).toBeUndefined();
    // @here: only people seen in the last 70 s.
    const d = await db();
    await d.delete(presence);
    await setPresence(p.ana.adminId, {});
    const anaBefore = (await notes(p.ana, "mention")).length;
    const cyBefore = (await notes(p.cy, "mention")).length;
    await sendMessage(p.owner, { channel: "production", body: "@here quick one" });
    expect((await notes(p.ana, "mention")).length).toBe(anaBefore + 1);
    expect((await notes(p.cy, "mention")).length).toBe(cyBefore);
  });

  it("a mention in a private channel never reaches someone outside it", async () => {
    const priv = await createChannel(p.ana, { name: "tiny-room", kind: "private", memberIds: [] });
    if (!priv.ok) throw new Error();
    const before = (await notes(p.cy, "mention")).length;
    await sendMessage(p.ana, { channel: priv.id, body: `${mentionToken(p.cy.adminId)} you there?` });
    expect((await notes(p.cy, "mention")).length).toBe(before);
  });
});

describe("link cards", () => {
  it("recognises workspace records and Drive files", async () => {
    expect(classifyLink("/admin/kits/0b0e7e8a-1111-4222-8333-944445555666")).toEqual({ kind: "kit", id: "0b0e7e8a-1111-4222-8333-944445555666" });
    expect(classifyLink("http://localhost:3000/admin/content/0b0e7e8a-1111-4222-8333-944445555666")).toMatchObject({ kind: "lesson" });
    expect(classifyLink("/admin/tasks#task-0b0e7e8a-1111-4222-8333-944445555666")).toMatchObject({ kind: "task" });
    expect(driveFileId("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit")).toBe("1AbCdEfGhIjKlMnOp");
    expect(driveFileId("https://evil.example/d/1AbCdEfGhIjKlMnOp")).toBeNull();
    const d = await db();
    const { kits } = await import("@/db/schema");
    const [k] = await d.select().from(kits).limit(1);
    const cards = await resolveCards([`/admin/kits/${k.id}`]);
    expect(cards.get(`/admin/kits/${k.id}`)).toMatchObject({ kind: "kit", title: k.name });
    const m = await sendMessage(p.cy, { channel: "production", body: `see /admin/kits/${k.id} and [it](/admin/kits/${k.id})` });
    expect(m.ok && m.message.cards.map((c) => c.title)).toEqual([k.name]);
  });

  it("private channel names never show in a card", async () => {
    const priv = await createChannel(p.ana, { name: "hush", kind: "private" });
    if (!priv.ok) throw new Error();
    expect((await resolveCards([`/admin/chat?c=${priv.id}`])).size).toBe(0);
    expect((await resolveCards(["/admin/chat?c=all"])).get("/admin/chat?c=all")).toMatchObject({ title: "# Everyone" });
  });
});

describe("search and quick switcher", () => {
  it("parses filters", () => {
    expect(parseQuery('"kit box" in:#production from:@ana before:2027-01-01 has:file -draft')).toMatchObject({ text: '"kit box" -draft', in: ["production"], from: ["ana"], hasFile: true });
  });

  it("finds words with stemming, respects membership and filters", async () => {
    const priv = await createChannel(p.ana, { name: "supplier-talks", kind: "private", memberIds: [p.ben.adminId] });
    if (!priv.ok) throw new Error();
    await sendMessage(p.ana, { channel: priv.id, body: "The magnets supplier raised prices" });
    await sendMessage(p.cy, { channel: "production", body: "Magnet order placed with the supplier" });
    const ben = await searchMessages(p.ben, "magnet supplier");
    expect(ben.hits.length).toBe(2);
    const cy = await searchMessages(p.cy, "magnet supplier");
    expect(cy.hits.map((h) => h.body)).toEqual(["Magnet order placed with the supplier"]);
    expect((await searchMessages(p.ben, "magnet -prices")).hits.map((h) => h.body)).toEqual(["Magnet order placed with the supplier"]);
    expect((await searchMessages(p.ben, "supplier from:cy")).hits.length).toBe(1);
    expect((await searchMessages(p.ben, "supplier in:supplier-talks")).hits.length).toBe(1);
    expect((await searchMessages(p.ben, "has:file")).hits.every((h) => h.files.length || h.drive.length)).toBe(true);
    expect((await searchMessages(p.ben, "is:pinned")).hits.length).toBeGreaterThan(0);
  });

  it("quick switcher finds channels, people, kits and lessons by name", async () => {
    const items = await quickSwitch(p.owner, "prod");
    expect(items.some((i) => i.kind === "channel" && i.label === "# Production")).toBe(true);
    const people = await quickSwitch(p.owner, "ana");
    expect(people.some((i) => i.kind === "person" && i.label === "ana")).toBe(true);
    const viewer = await quickSwitch(p.vi, "");
    expect(viewer.some((i) => i.kind === "kit" || i.kind === "lesson")).toBe(false);
  });
});

describe("scheduling, reminders, push and digests", () => {
  it("a scheduled message sends at its time, once", async () => {
    const due = new Date(Date.now() + 60_000);
    const s = await scheduleMessage(p.ben, { channel: "curriculum", body: "Good morning team", dueAt: due });
    expect(s.ok).toBe(true);
    expect(await scheduleMessage(p.ben, { channel: "curriculum", body: "past", dueAt: new Date() })).toMatchObject({ ok: false });
    expect((await deliverDue(new Date(Date.now()))).scheduled).toBe(0);
    const r = await deliverDue(new Date(due.getTime() + 1000));
    expect(r.scheduled).toBe(1);
    expect((await deliverDue(new Date(due.getTime() + 2000))).scheduled).toBe(0);
    const list = await channelMessages(p.ana, "curriculum");
    expect(list.ok && list.messages.some((m) => m.body === "Good morning team" && m.senderId === p.ben.adminId)).toBe(true);
    const d = await db();
    const [row] = await d.select().from(scheduledMessages);
    expect(row.messageId).toBeTruthy();
  });

  it("reminders arrive in Activity", async () => {
    const m = await sendMessage(p.ana, { channel: "all", body: "Order more magnets" });
    if (!m.ok) throw new Error();
    const due = new Date(Date.now() + 120_000);
    expect(await createReminder(p.cy, { messageId: m.message.id, dueAt: due })).toMatchObject({ ok: true });
    await deliverDue(new Date(due.getTime() + 1));
    const rem = await notes(p.cy, "reminder");
    expect(rem.map((n) => n.body)).toEqual(["Order more magnets"]);
  });

  it("push goes only to people who are away, not in DND or quiet hours", async () => {
    const sent: string[] = [];
    __setPushTransport(async (sub) => {
      sent.push(sub.endpoint);
      return { statusCode: 201 };
    });
    const { savePushSubscription } = await import("@/lib/team/push");
    await savePushSubscription(p.ana.adminId, { endpoint: "https://push.example/ana", keys: { p256dh: "k", auth: "a" } });
    await savePushSubscription(p.ben.adminId, { endpoint: "https://push.example/ben", keys: { p256dh: "k", auth: "a" } });
    const d = await db();
    await d.delete(presence);
    await setPresence(p.ana.adminId, {}); // ana is active in a tab
    expect(await pushRecipients([p.ana.adminId, p.ben.adminId])).toEqual([p.ben.adminId]);
    await setPresence(p.ben.adminId, { status: "away", dndUntil: new Date(Date.now() + 3600_000) });
    expect(await pushRecipients([p.ben.adminId])).toEqual([]);
    await setPresence(p.ben.adminId, { dndUntil: null });
    expect(await pushRecipients([p.ben.adminId])).toEqual([p.ben.adminId]);
    await sendMessage(p.owner, { channel: "curriculum", body: `${mentionToken(p.ben.adminId)} ping` });
    expect(sent).toContain("https://push.example/ben");
    expect(sent).not.toContain("https://push.example/ana");
    expect(inQuietHours({ quietStart: 22, quietEnd: 7, timeZone: "UTC" }, new Date("2026-11-16T23:30:00Z"))).toBe(true);
    expect(inQuietHours({ quietStart: 22, quietEnd: 7, timeZone: "UTC" }, new Date("2026-11-16T12:00:00Z"))).toBe(false);
  });

  it("digest email lists unread mentions and goes to the outbox", async () => {
    expect(digestDue({ digest: "daily", timeZone: "UTC", lastDigestAt: null }, new Date("2026-11-16T09:00:00Z"))).toBe(true);
    expect(digestDue({ digest: "daily", timeZone: "UTC", lastDigestAt: null }, new Date("2026-11-16T06:00:00Z"))).toBe(false);
    expect(digestDue({ digest: "off", timeZone: "UTC", lastDigestAt: null })).toBe(false);
    const dig = await buildDigest(p.ben.adminId, null);
    expect(dig?.text).toContain("mentioned you");
    await setNotifyPrefs(p.ben.adminId, { digest: "hourly" });
    // An earlier deliverDue() may already have sent Ben's daily digest (it's due after 8:00 New York time), so start clean.
    await (await db()).update(notifyPrefs).set({ lastDigestAt: null }).where(eq(notifyPrefs.adminId, p.ben.adminId));
    const r = await deliverDue(new Date());
    expect(r.digests).toBeGreaterThan(0);
    const files = await fs.readdir(outbox);
    const all = await Promise.all(files.map((f) => fs.readFile(path.join(outbox, f), "utf8")));
    expect(all.some((e) => e.includes("To: ben@curiocrate.org") && e.includes("mentioned you"))).toBe(true);
  });
});

describe("huddles", () => {
  it("refuses non-members and explains missing LiveKit keys", async () => {
    const priv = await createChannel(p.ana, { name: "huddle-room", kind: "private" });
    if (!priv.ok) throw new Error();
    expect(await joinHuddle(p.cy, priv.id)).toMatchObject({ ok: false, status: 403 });
    expect(huddleConfigured()).toBe(false);
    expect(await joinHuddle(p.ana, priv.id)).toMatchObject({ ok: false, status: 503 });
  });

  it("mints a LiveKit token for members when configured", async () => {
    process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "APIkey";
    process.env.LIVEKIT_API_SECRET = "secret-secret-secret-secret-secret-secret";
    try {
      const r = await joinHuddle(p.ana, "curriculum");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const claims = JSON.parse(Buffer.from(r.token.split(".")[1], "base64url").toString());
      expect(claims).toMatchObject({ iss: "APIkey", sub: p.ana.adminId, video: { room: "huddle:curriculum", roomJoin: true } });
      expect(r.huddle.participants).toEqual([p.ana.adminId]);
    } finally {
      delete process.env.LIVEKIT_URL;
      delete process.env.LIVEKIT_API_KEY;
      delete process.env.LIVEKIT_API_SECRET;
    }
  });
});
