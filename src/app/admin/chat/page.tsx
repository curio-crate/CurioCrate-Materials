import { canEdit, ROLE_LABEL } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/viewer";
import { canRead, listChannelsFor } from "@/lib/team/channels";
import { listGroups } from "@/lib/team/groups";
import { teamDirectory } from "@/lib/team/people";
import { presenceSnapshot } from "@/lib/team/presence";
import { ChatApp } from "./ChatApp";

export const metadata = { title: "Chat" };

// Studio chat: public channels open to every role (cross-department on purpose), private channels and group chats
// for their members, and one-to-one conversations. Messages arrive over the live event stream (polling as fallback).
export default async function ChatPage(props: PageProps<"/admin/chat">) {
  const actor = await requireAdmin();
  const sp = await props.searchParams;
  const [people, channels, presence, groups] = await Promise.all([teamDirectory(), listChannelsFor(actor.adminId), presenceSnapshot(), listGroups()]);
  const me = people.find((p) => p.id === actor.adminId);
  const asked = typeof sp.c === "string" ? sp.c : "all";
  return (
    <ChatApp
      me={{ id: actor.adminId, name: me?.name ?? actor.email, isAdmin: actor.role === "admin", canEdit: canEdit(actor.role), isStaff: actor.role === "admin" || actor.role === "head_curriculum" || actor.role === "head_production" }}
      people={people.filter((p) => p.id !== actor.adminId && p.active).map((p) => ({ id: p.id, name: p.name, role: ROLE_LABEL[p.role], avatarKey: p.avatarKey }))}
      everyone={people.map((p) => ({ id: p.id, name: p.name, avatarKey: p.avatarKey }))}
      groups={groups.map((g) => ({ handle: g.handle, name: g.name }))}
      channels={channels}
      presence={presence}
      initialChannel={(await canRead(actor.adminId, asked)) ? asked : "all"}
      initialThread={typeof sp.t === "string" && /^[0-9a-f-]{36}$/i.test(sp.t) ? sp.t : null}
    />
  );
}
