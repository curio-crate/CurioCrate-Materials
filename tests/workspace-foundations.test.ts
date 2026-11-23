import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { adminUsers, channelMembers, channels, chatMessages, chatReads } from "@/db/schema";
import { adminLogin, createAdmin, type CompanyAdmin } from "@/lib/auth/admin";
import { asRole, can, canEdit, departmentOf, ROLE_GROUPS, STUDIO_ROLES, tierOf, WORKSPACE_TIERS } from "@/lib/auth/roles";
import { addMembers, archiveChannel, canRead, createChannel, createGroupDm, ensureChannelRow, joinChannel, leaveChannel, listChannelsFor, removeMember, scopesFor, updateChannel } from "@/lib/team/channels";
import { channelMessages, deleteMessage, markSeen, sendMessage, unreadByChannel } from "@/lib/team/chat";
import { ALL_SCOPE, channelScope, emit, eventsAfter, latestEventId, pruneEvents, userScope } from "@/lib/team/events";
import { inDoNotDisturb, ONLINE_WINDOW_MS, presenceSnapshot, setPresence, touchPresence } from "@/lib/team/presence";
import { restoreTrash, listTrash } from "@/lib/team/trash";
import { dmChannel, PUBLIC_CHANNELS } from "@/lib/team/shared";
import { freshDb } from "./helpers/db";

// Phase 1a (docs/workspace/00-audit.md section 5): the viewer role and tiers, channels as rows with the original ids
// kept, the live event outbox, read markers that only move when a conversation is seen, and presence.

type Who = { adminId: string; id: string; role: ReturnType<typeof asRole>; email: string; name: string };
const people: Record<string, Who> = {};

async function account(username: string): Promise<Who> {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.username, username));
  return { adminId: u.id, id: u.id, role: asRole(u.role), email: u.username, name: u.name };
}

beforeAll(async () => {
  await freshDb();
  expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "w1")).ok).toBe(true);
  people.owner = await account("CurioCrateAdmin");
  const add = async (key: string, role: string) => {
    const email = `${key}@curiocrate.org`;
    expect(await createAdmin({ ...people.owner, username: people.owner.email, sessionId: "test" } as CompanyAdmin, { email, name: key, role, password: "correct horse battery staple" })).toMatchObject({ ok: true });
    people[key] = await account(email);
  };
  await add("head", "head_curriculum");
  await add("dir", "director_curriculum");
  await add("po", "product");
  await add("viewer", "viewer");
});

describe("roles and workspace tiers", () => {
  it("maps the Studio roles onto Admin, Staff, Creator and Viewer", () => {
    expect(WORKSPACE_TIERS).toEqual(["admin", "staff", "creator", "viewer"]);
    expect(tierOf("admin")).toBe("admin");
    expect(tierOf("head_production")).toBe("staff");
    expect(tierOf("head_curriculum")).toBe("staff");
    expect(tierOf("product")).toBe("creator");
    expect(tierOf("director_curriculum")).toBe("creator");
    expect(tierOf("viewer")).toBe("viewer");
    expect(STUDIO_ROLES.every((r) => tierOf(r))).toBe(true);
  });

  it("a viewer changes nothing and belongs to no department, but is a real role in the picker", () => {
    expect(canEdit("viewer")).toBe(false);
    expect(canEdit("director_curriculum") && canEdit("product") && canEdit("admin")).toBe(true);
    expect(departmentOf("viewer")).toBeNull();
    expect(["lessons", "library", "kits", "codes", "schools", "teachers", "team", "trash"].some((p) => can("viewer", p as never))).toBe(false);
    expect(ROLE_GROUPS.flatMap((g) => g.roles)).toContain("viewer");
    expect(asRole("viewer")).toBe("viewer");
    expect(asRole("nonsense")).toBe("director_curriculum");
  });
});

describe("channels", () => {
  it("seeds the three original public channels with their ids and puts every account in them", async () => {
    const d = await db();
    const rows = await d.select().from(channels).where(eq(channels.kind, "public"));
    expect(rows.map((r) => r.id).sort()).toEqual(PUBLIC_CHANNELS.map((c) => c.id).sort());
    for (const who of Object.values(people)) {
      const mine = await d.select().from(channelMembers).where(eq(channelMembers.adminId, who.id));
      expect(mine.map((m) => m.channelId).sort()).toEqual(expect.arrayContaining(["all", "curriculum", "production"]));
    }
    const list = await listChannelsFor(people.viewer.id);
    expect(list.filter((c) => c.kind === "public").every((c) => c.joined)).toBe(true);
  });

  it("creates the row for an old-style one-to-one chat the first time it is used, with its two members", async () => {
    const dm = dmChannel(people.head.id, people.dir.id);
    expect(await ensureChannelRow(dm)).toMatchObject({ id: dm, kind: "dm" });
    const d = await db();
    const members = await d.select().from(channelMembers).where(eq(channelMembers.channelId, dm));
    expect(members.map((m) => m.adminId).sort()).toEqual([people.head.id, people.dir.id].sort());
    expect(await canRead(people.head.id, dm)).toBe(true);
    expect(await canRead(people.po.id, dm)).toBe(false);
    expect(await ensureChannelRow("dm:not-a-uuid:nope")).toBeNull();
    expect(await ensureChannelRow("random")).toBeNull();
  });

  it("messages written before channels were rows still belong to their conversation", async () => {
    const d = await db();
    const dm = dmChannel(people.po.id, people.viewer.id);
    // Simulate a row from before migration 0009: a message in a dm channel with no channels row yet.
    await d.insert(chatMessages).values({ channel: dm, senderId: people.po.id, body: "from the old days" });
    expect((await d.select().from(channels).where(eq(channels.id, dm))).length).toBe(0);
    const read = await channelMessages(people.viewer, dm);
    expect(read.ok && read.messages.map((m) => m.body)).toContain("from the old days");
    expect((await d.select().from(channels).where(eq(channels.id, dm))).length).toBe(1);
  });

  it("private channels are invisible to non-members in listing, reading, unread and the event scopes", async () => {
    const made = await createChannel(people.head, { name: "Luminol v2", kind: "private", topic: "The next luminol kit", memberIds: [people.dir.id] });
    expect(made.ok).toBe(true);
    const id = (made as { id: string }).id;
    expect(await canRead(people.dir.id, id)).toBe(true);
    expect(await canRead(people.po.id, id)).toBe(false);
    expect((await listChannelsFor(people.po.id)).some((c) => c.id === id)).toBe(false);
    expect((await listChannelsFor(people.dir.id)).find((c) => c.id === id)).toMatchObject({ kind: "private", name: "Luminol v2", joined: true });
    expect(await sendMessage(people.po, { channel: id, body: "hello?" })).toMatchObject({ ok: false });
    expect((await sendMessage(people.head, { channel: id, body: "secret plans" })).ok).toBe(true);
    expect(await channelMessages(people.po, id)).toMatchObject({ ok: false });
    expect((await unreadByChannel(people.po.id))[id]).toBeUndefined();
    expect((await unreadByChannel(people.dir.id))[id]).toBe(1);
    expect(await scopesFor(people.po.id)).not.toContain(channelScope(id));
    expect(await scopesFor(people.dir.id)).toContain(channelScope(id));
    // Only the owner, a head or an admin adds people to a private channel.
    expect(await addMembers(people.dir, id, [people.po.id])).toMatchObject({ ok: false });
    expect(await addMembers(people.head, id, [people.po.id])).toMatchObject({ ok: true, added: 1 });
    expect(await canRead(people.po.id, id)).toBe(true);
    expect(await removeMember(people.head, id, people.po.id)).toMatchObject({ ok: true });
    expect(await canRead(people.po.id, id)).toBe(false);
  });

  it("viewers can't create channels; creators can; names are unique; the original channels keep their names", async () => {
    expect(await createChannel(people.viewer, { name: "Mine", kind: "public" })).toMatchObject({ ok: false });
    const a = await createChannel(people.po, { name: "Suppliers", kind: "public", purpose: "Who sells what" });
    expect(a.ok).toBe(true);
    expect(await createChannel(people.dir, { name: "suppliers ", kind: "public" })).toMatchObject({ ok: false }); // same name, trimmed
    expect(await createChannel(people.dir, { name: "S", kind: "public" })).toMatchObject({ ok: false });
    expect(await updateChannel(people.po, "all", { name: "Everybody" })).toMatchObject({ ok: false });
    expect(await updateChannel(people.po, "all", { topic: "Hello team" })).toMatchObject({ ok: true });
  });

  it("joining and leaving a public channel changes what is listed and counted, not what can be read", async () => {
    const id = (await createChannel(people.po, { name: "Printing", kind: "public" }) as { id: string }).id;
    expect((await listChannelsFor(people.dir.id)).find((c) => c.id === id)?.joined).toBe(false);
    expect(await canRead(people.dir.id, id)).toBe(true);
    await sendMessage(people.po, { channel: id, body: "labels arrived" });
    expect((await unreadByChannel(people.dir.id))[id]).toBeUndefined();
    expect(await joinChannel(people.dir, id)).toMatchObject({ ok: true });
    expect((await unreadByChannel(people.dir.id))[id]).toBe(1);
    expect(await leaveChannel(people.dir, id)).toMatchObject({ ok: true });
    expect((await unreadByChannel(people.dir.id))[id]).toBeUndefined();
    expect(await leaveChannel(people.dir, "all")).toMatchObject({ ok: false });
    expect(await leaveChannel(people.dir, dmChannel(people.dir.id, people.head.id))).toMatchObject({ ok: false });
  });

  it("archiving makes a channel read-only; the original channels can't be archived", async () => {
    const id = (await createChannel(people.po, { name: "Old pilot", kind: "public" }) as { id: string }).id;
    expect(await archiveChannel(people.dir, id, true)).toMatchObject({ ok: false }); // not the owner, not staff
    expect(await archiveChannel(people.head, id, true)).toMatchObject({ ok: true });
    expect(await sendMessage(people.po, { channel: id, body: "too late" })).toMatchObject({ ok: false });
    expect((await channelMessages(people.po, id)).ok).toBe(true);
    expect(await archiveChannel(people.owner, "all", true)).toMatchObject({ ok: false });
  });

  it("a group chat needs three people, is members-only, and the same people get the same chat", async () => {
    expect(await createGroupDm(people.head, [people.dir.id])).toMatchObject({ ok: false });
    const g = await createGroupDm(people.head, [people.dir.id, people.po.id]);
    expect(g.ok).toBe(true);
    const id = (g as { id: string }).id;
    expect(await createGroupDm(people.dir, [people.head.id, people.po.id])).toMatchObject({ ok: true, id });
    expect(await canRead(people.viewer.id, id)).toBe(false);
    expect((await listChannelsFor(people.po.id)).find((c) => c.id === id)).toMatchObject({ kind: "group", memberIds: expect.arrayContaining([people.head.id, people.dir.id, people.po.id]) });
  });
});

describe("live events", () => {
  it("a sent message is an event in its channel scope; a deleted one too", async () => {
    const start = await latestEventId();
    const sent = await sendMessage(people.po, { channel: "production", body: "parts are in" });
    expect(sent.ok).toBe(true);
    const mine = await eventsAfter(start, await scopesFor(people.dir.id));
    expect(mine.map((e) => e.kind)).toContain("message");
    expect(mine.find((e) => e.kind === "message")?.payload).toMatchObject({ message: { body: "parts are in", channel: "production" } });
    if (sent.ok) await deleteMessage(people.po, sent.message.id);
    const after = await eventsAfter(mine[mine.length - 1].id, [channelScope("production")]);
    expect(after.find((e) => e.kind === "message")?.payload).toMatchObject({ message: { id: sent.ok ? sent.message.id : "", deleted: true } });
  });

  it("events are delivered only in the scopes a person may see, in order, from a cursor", async () => {
    const start = await latestEventId();
    await emit(userScope(people.dir.id), "notification", { title: "for dir" });
    await emit(channelScope("curriculum"), "typing", { who: people.head.id });
    await emit(ALL_SCOPE, "presence", { adminId: people.head.id, online: true });
    const forPo = await eventsAfter(start, await scopesFor(people.po.id));
    expect(forPo.map((e) => e.kind)).toEqual(["typing", "presence"]);
    const forDir = await eventsAfter(start, await scopesFor(people.dir.id));
    expect(forDir.map((e) => e.kind)).toEqual(["notification", "typing", "presence"]);
    expect(forDir.every((e, i) => i === 0 || e.id > forDir[i - 1].id)).toBe(true);
    expect(await eventsAfter(forDir[forDir.length - 1].id, await scopesFor(people.dir.id))).toEqual([]);
  });

  it("restoring a deleted message from Recently deleted is an event too, and pruning removes old events", async () => {
    const sent = await sendMessage(people.dir, { channel: "all", body: "oops" });
    if (!sent.ok) throw new Error(sent.error);
    await deleteMessage(people.dir, sent.message.id);
    const start = await latestEventId();
    const item = (await listTrash()).find((t) => t.kind === "message" && t.title === "oops")!;
    expect(await restoreTrash({ adminId: people.owner.id, email: people.owner.email }, item.id)).toMatchObject({ ok: true });
    const ev = await eventsAfter(start, [channelScope("all")]);
    expect(ev.find((e) => e.kind === "message")?.payload).toMatchObject({ message: { id: sent.message.id, deleted: false, body: "oops" } });
    expect(await pruneEvents(new Date(Date.now() + 25 * 3600_000))).toBeGreaterThan(0);
    expect(await latestEventId()).toBeGreaterThanOrEqual(0);
  });
});

describe("read markers", () => {
  it("move when a conversation is opened or seen, never when it is polled", async () => {
    const dm = dmChannel(people.head.id, people.viewer.id);
    await sendMessage(people.head, { channel: dm, body: "one" });
    expect((await unreadByChannel(people.viewer.id))[dm]).toBe(1);
    const opened = await channelMessages(people.viewer, dm);
    expect((await unreadByChannel(people.viewer.id))[dm]).toBeUndefined();
    await new Promise((r) => setTimeout(r, 5));
    await sendMessage(people.head, { channel: dm, body: "two" });
    expect((await unreadByChannel(people.viewer.id))[dm]).toBe(1);
    // A background poll brings the message but does not count as reading it.
    const polled = await channelMessages(people.viewer, dm, opened.ok ? new Date(opened.now) : null);
    expect(polled.ok && polled.messages.map((m) => m.body)).toContain("two");
    expect((await unreadByChannel(people.viewer.id))[dm]).toBe(1);
    // Seeing it does.
    expect(await markSeen(people.viewer, dm)).toMatchObject({ ok: true });
    expect((await unreadByChannel(people.viewer.id))[dm]).toBeUndefined();
    expect(await markSeen(people.po, dm)).toMatchObject({ ok: false });
    const d = await db();
    const [row] = await d.select().from(chatReads).where(eq(chatReads.adminId, people.viewer.id));
    expect(row).toBeTruthy();
  });

  it("a viewer can take part in chat", async () => {
    expect((await sendMessage(people.viewer, { channel: "all", body: "hello from a viewer" })).ok).toBe(true);
  });
});

describe("presence", () => {
  it("heartbeats make someone online; silence or 'away' makes them not", async () => {
    await touchPresence(people.head.id);
    expect((await presenceSnapshot()).find((p) => p.adminId === people.head.id)).toMatchObject({ online: true, status: "auto" });
    expect((await presenceSnapshot(new Date(Date.now() + ONLINE_WINDOW_MS + 1000))).find((p) => p.adminId === people.head.id)?.online).toBe(false);
    await setPresence(people.head.id, { status: "away", statusText: "At the workshop" });
    expect((await presenceSnapshot()).find((p) => p.adminId === people.head.id)).toMatchObject({ online: false, status: "away", statusText: "At the workshop" });
    await setPresence(people.head.id, { status: "auto", dndUntil: new Date(Date.now() + 3600_000) });
    expect(await inDoNotDisturb(people.head.id)).toBe(true);
    expect(await inDoNotDisturb(people.po.id)).toBe(false);
  });
});
