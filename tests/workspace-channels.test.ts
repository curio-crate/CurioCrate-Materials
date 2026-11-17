import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { adminUsers } from "@/db/schema";
import { adminLogin, createAdmin, type CompanyAdmin } from "@/lib/auth/admin";
import { asRole } from "@/lib/auth/roles";
import { browseChannels, createChannel, joinChannel } from "@/lib/team/channels";
import { addGroupMember, cleanHandle, createGroup, deleteGroup, listGroups, removeGroupMember, resolveHandle, setGroupMembers, updateGroup } from "@/lib/team/groups";
import { freshDb } from "./helpers/db";

// PR 1b: browsing public channels and user groups (the people behind @handles).

type Who = { adminId: string; id: string; role: ReturnType<typeof asRole>; email: string };
const people: Record<string, Who> = {};

async function account(username: string): Promise<Who> {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.username, username));
  return { adminId: u.id, id: u.id, role: asRole(u.role), email: u.username };
}

beforeAll(async () => {
  await freshDb();
  expect((await adminLogin("CurioCrateAdmin", "WeLuvCurie@3322", "c1")).ok).toBe(true);
  people.owner = await account("CurioCrateAdmin");
  const add = async (key: string, role: string) => {
    const email = `${key}@curiocrate.org`;
    expect(await createAdmin({ ...people.owner, username: people.owner.email, name: "owner", sessionId: "test" } as CompanyAdmin, { email, name: key, role, password: "correct horse battery staple" })).toMatchObject({ ok: true });
    people[key] = await account(email);
  };
  await add("head", "head_production");
  await add("dir", "director_curriculum");
  await add("po", "product");
  await add("viewer", "viewer");
});

describe("browse", () => {
  it("lists every public channel with a joined flag and member count, archived last", async () => {
    const made = await createChannel(people.po, { name: "Shipping", kind: "public", purpose: "Boxes out the door" });
    expect(made.ok).toBe(true);
    await createChannel(people.po, { name: "Secret", kind: "private" });
    const list = await browseChannels(people.dir.id);
    expect(list.map((c) => c.name)).toEqual(expect.arrayContaining(["Everyone", "Curriculum", "Production", "Shipping"]));
    expect(list.some((c) => c.name === "Secret")).toBe(false);
    const shipping = list.find((c) => c.name === "Shipping")!;
    expect(shipping).toMatchObject({ joined: false, members: 1 });
    expect(list.find((c) => c.id === "all")).toMatchObject({ joined: true, members: 5 });
    await joinChannel(people.dir, shipping.id);
    expect((await browseChannels(people.dir.id)).find((c) => c.id === shipping.id)).toMatchObject({ joined: true, members: 2 });
  });
});

describe("user groups", () => {
  it("cleans handles and refuses reserved ones", () => {
    expect(cleanHandle("@Kit Team!")).toBe("kit-team");
    expect(cleanHandle("  --x--  ")).toBe("x");
  });

  it("admins and heads manage groups; creators and viewers can't", async () => {
    expect(await createGroup(people.dir, { handle: "kit-team", name: "Kit team" })).toMatchObject({ ok: false });
    expect(await createGroup(people.viewer, { handle: "kit-team", name: "Kit team" })).toMatchObject({ ok: false });
    const g = await createGroup(people.head, { handle: "Kit Team", name: "Kit team", description: "Everyone building the next kit", memberIds: [people.po.id, people.dir.id] });
    expect(g).toMatchObject({ ok: true, handle: "kit-team" });
    expect(await createGroup(people.owner, { handle: "kit-team", name: "Again" })).toMatchObject({ ok: false });
    expect(await createGroup(people.owner, { handle: "channel", name: "Nope" })).toMatchObject({ ok: false });
    expect(await createGroup(people.owner, { handle: "curriculum", name: "Nope" })).toMatchObject({ ok: false });
    const list = await listGroups();
    expect(list).toHaveLength(1);
    expect(list[0].memberIds.sort()).toEqual([people.po.id, people.dir.id].sort());
  });

  it("members change, handles resolve, departments resolve from roles", async () => {
    const [g] = await listGroups();
    expect(await addGroupMember(people.owner, g.id, people.viewer.id)).toMatchObject({ ok: true });
    expect((await resolveHandle("@kit-team"))!.sort()).toEqual([people.po.id, people.dir.id, people.viewer.id].sort());
    expect(await removeGroupMember(people.owner, g.id, people.viewer.id)).toMatchObject({ ok: true });
    expect(await setGroupMembers(people.head, g.id, [people.po.id])).toMatchObject({ ok: true, members: 1 });
    expect(await resolveHandle("kit-team")).toEqual([people.po.id]);
    expect(await setGroupMembers(people.po, g.id, [])).toMatchObject({ ok: false });
    expect((await resolveHandle("production"))!.sort()).toEqual([people.head.id, people.po.id].sort());
    expect(await resolveHandle("curriculum")).toEqual([people.dir.id]);
    expect(await resolveHandle("admins")).toEqual([people.owner.id]);
    expect(await resolveHandle("nobody")).toBeNull();
    expect(await updateGroup(people.owner, g.id, { name: "Kit crew" })).toMatchObject({ ok: true });
    expect((await listGroups())[0].name).toBe("Kit crew");
    expect(await deleteGroup(people.dir, g.id)).toMatchObject({ ok: false });
    expect(await deleteGroup(people.owner, g.id)).toMatchObject({ ok: true });
    expect(await listGroups()).toEqual([]);
  });
});
