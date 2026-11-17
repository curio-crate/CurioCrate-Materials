import { Icon } from "@/components/ui/Icon";
import type { GroupDTO } from "@/lib/team/groups";
import { Avatar } from "../Avatar";
import { ConfirmSubmit } from "../Confirm";
import { createGroupAction, deleteGroupAction, setGroupMembersAction } from "./actions";

type Person = { id: string; name: string; role: string; avatarKey: string | null };

/** User groups (@handles) on Team & roles: who is in @kit-team, and so on. Departments resolve from roles. */
export function GroupsSection({ groups, people }: { groups: GroupDTO[]; people: Person[] }) {
  return (
    <section className="st-section" aria-labelledby="groups-h" id="groups">
      <div className="st-sectionHead">
        <h2 id="groups-h" className="st-h2">
          Groups
        </h2>
        <span className="hint">
          {groups.length} group{groups.length === 1 ? "" : "s"} · @curriculum, @production and @admins come from roles
        </span>
      </div>
      <p className="hint" style={{ maxWidth: 640, marginBottom: 14 }}>
        A group is a handle for a set of people: mention @kit-team in chat to reach all of them, or add them to a channel in one go.
      </p>

      <div className="st-grid" style={{ alignItems: "start" }}>
        {groups.map((g) => (
          <div key={g.id} className="st-card st-step" style={{ padding: 16 }}>
            <div className="st-stepHead" style={{ justifyContent: "space-between" }}>
              <span>
                <strong style={{ color: "var(--st-heading)" }}>@{g.handle}</strong>
                <span className="hint" style={{ display: "block" }}>
                  {g.name}
                  {g.description ? ` · ${g.description}` : ""}
                </span>
              </span>
              <span className="st-pill st-pill-muted">{g.memberIds.length}</span>
            </div>
            <form action={setGroupMembersAction} className="st-step" id={`group-${g.id}`}>
              <input type="hidden" name="id" value={g.id} />
              <div className="st-checkList" role="group" aria-label={`Members of @${g.handle}`} style={{ maxHeight: 220 }}>
                {people.map((p) => (
                  <label key={p.id} className="st-checkRow">
                    <input type="checkbox" name="members" value={p.id} defaultChecked={g.memberIds.includes(p.id)} />
                    <Avatar person={p} size={22} />
                    <span style={{ minWidth: 0 }}>
                      {p.name} <span className="hint">· {p.role}</span>
                    </span>
                  </label>
                ))}
              </div>
            </form>
            <div className="row" style={{ gap: 8, justifyContent: "space-between" }}>
              <button className="btn btn-xs btn-solid" form={`group-${g.id}`}>
                Save members
              </button>
              <form action={deleteGroupAction}>
                <input type="hidden" name="id" value={g.id} />
                <ConfirmSubmit className="btn btn-xs btn-danger" title={`Delete @${g.handle}?`} message="Mentions of this handle stop reaching anyone. Channels and messages are not affected." confirmLabel="Delete group">
                  Delete
                </ConfirmSubmit>
              </form>
            </div>
          </div>
        ))}

        <form action={createGroupAction} className="st-card st-step" style={{ padding: 16 }}>
          <div className="st-stepHead">
            <span className="st-tileIcon" aria-hidden="true">
              <Icon name="plus" size={16} />
            </span>
            <strong style={{ color: "var(--st-heading)" }}>New group</strong>
          </div>
          <div className="field">
            <label className="label" htmlFor="g-handle">
              Handle
            </label>
            <input id="g-handle" name="handle" className="input" required minLength={2} maxLength={32} placeholder="kit-team" pattern="[A-Za-z0-9@ -]+" />
          </div>
          <div className="field">
            <label className="label" htmlFor="g-name">
              Name
            </label>
            <input id="g-name" name="name" className="input" maxLength={80} placeholder="Kit team" />
          </div>
          <div className="field">
            <label className="label" htmlFor="g-desc">
              What it is for <span className="hint">(optional)</span>
            </label>
            <input id="g-desc" name="description" className="input" maxLength={250} />
          </div>
          <div className="st-checkList" role="group" aria-label="Members of the new group" style={{ maxHeight: 220 }}>
            {people.map((p) => (
              <label key={p.id} className="st-checkRow">
                <input type="checkbox" name="members" value={p.id} />
                <Avatar person={p} size={22} />
                <span style={{ minWidth: 0 }}>
                  {p.name} <span className="hint">· {p.role}</span>
                </span>
              </label>
            ))}
          </div>
          <div>
            <button className="btn btn-sm btn-solid">Create group</button>
          </div>
        </form>
      </div>
    </section>
  );
}
