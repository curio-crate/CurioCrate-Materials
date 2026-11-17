import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { platformStats } from "@/lib/admin";
import { getCompanyAdmin, usesDevPassword } from "@/lib/auth/admin";
import { can, ROLE_BLURB, ROLE_LABEL, type StudioPerm } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/viewer";
import { LESSON_TYPES, studioContent } from "@/lib/cms";
import { serviceModes } from "@/lib/env";
import { dashboard } from "@/lib/ops";
import { LocalTime } from "./LocalTime";
import { Notice } from "./Notice";

export const metadata = { title: "Home" };

const TILES: { perm: StudioPerm; href: string; icon: string; title: string; text: string; count?: "lessons" | "materials" | "kits" | "codes" | "orgs" | "teachers" }[] = [
  { perm: "lessons", href: "/admin/content", icon: "interactive", title: "Lessons", text: "Create lessons from your JavaScript activities and attach training, demos and manuals.", count: "lessons" },
  { perm: "library", href: "/admin/files", icon: "folder", title: "Materials library", text: "Each kit's profile: details, manuals, lessons and parts. Publish kits from here.", count: "materials" },
  { perm: "kits", href: "/admin/kits", icon: "box", title: "Kits", text: "The kit directory: create online or physical kits and see parts and pricing.", count: "kits" },
  { perm: "codes", href: "/admin/orders", icon: "key", title: "Kit codes", text: "Generate codes in bulk for an order, print QR sheets, export CSV.", count: "codes" },
  { perm: "schools", href: "/admin/schools", icon: "school", title: "Schools", text: "School licenses, districts, email domains and join codes.", count: "orgs" },
  { perm: "teachers", href: "/admin/access", icon: "users", title: "Teacher access", text: "Look up a teacher, move or revoke their kits, approve school joins.", count: "teachers" },
  { perm: "security", href: "/admin/security", icon: "shield", title: "Security", text: "Code-sharing signals and failed Studio sign-ins." },
  { perm: "team", href: "/admin/team", icon: "user", title: "Team & roles", text: "Add people by email and choose what they can open." },
];

export default async function StudioHome(props: PageProps<"/admin">) {
  const actor = await requireAdmin();
  const sp = await props.searchParams;
  const me = await getCompanyAdmin();
  const role = actor.role;
  const [content, stats, devPassword, dash] = await Promise.all([studioContent(), can(role, "codes") ? platformStats() : null, can(role, "team") ? usesDevPassword(actor.adminId) : false, dashboard(actor)]);
  const counts = {
    lessons: content.items.filter((i) => !i.parentId && LESSON_TYPES.includes(i.type)).length,
    materials: content.items.filter((i) => i.type === "pdf" || i.type === "manual" || !!i.materialKind).length,
    kits: content.kits.length,
    codes: stats?.codes ?? null,
    orgs: stats?.orgs ?? null,
    teachers: stats?.teachers ?? null,
  };
  const notCloud = can(role, "team") ? serviceModes().filter((m) => m.mode !== "live").map((m) => m.service.split(" (")[0]) : [];
  const first = (me?.name ?? "").split(/[\s@]/)[0];

  return (
    <>
      {sp.denied && (
        <p className="alert alert-warning" role="alert" style={{ marginBottom: 20 }}>
          Your role ({ROLE_LABEL[role]}) can&apos;t open that page. Ask an admin if you need it.
        </p>
      )}
      <Notice sp={sp} />
      <section className="st-hero" aria-labelledby="hello">
        <div>
          <h1 id="hello" className="st-title">
            {first ? `Welcome back, ${first}.` : "Welcome back."}
          </h1>
          <p className="st-sub">
            <span className="st-pill" style={{ marginRight: 8 }}>
              {ROLE_LABEL[role]}
            </span>
            {ROLE_BLURB[role]}
          </p>
        </div>
        {can(role, "lessons") && (
          <Link href="/admin/content?new=1" className="btn btn-solid btn-lg">
            <Icon name="plus" size={18} /> Create a new lesson
          </Link>
        )}
      </section>

      {devPassword && (
        <p className="alert alert-warning" role="alert" style={{ marginBottom: 12 }}>
          <span>
            This account still uses the development password from the test code. <Link className="link" href="/admin/account">Change it now</Link>.
          </span>
        </p>
      )}
      {!!notCloud.length && (
        <p className="alert" role="status" style={{ marginBottom: 20 }}>
          <span>
            Running locally: {notCloud.join(", ")}. The live site needs these in the cloud. <Link className="link" href="/admin/team#sys-h">Details</Link>
          </span>
        </p>
      )}

      <section aria-label="Dashboard" className="st-grid" style={{ marginBottom: 28, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
        <div className="st-card stack" style={{ gap: 10 }}>
          <div className="st-sectionHead" style={{ margin: 0 }}>
            <h2 className="st-h2">My to-dos</h2>
            <Link className="text-link" href="/admin/tasks">
              {dash.myTasks.length} open
            </Link>
          </div>
          <ul className="stack" style={{ gap: 6, listStyle: "none", padding: 0, margin: 0 }}>
            {dash.myTasks.slice(0, 6).map((t) => (
              <li key={t.id}>
                <Link className="link" href={`/admin/tasks#task-${t.id}`}>
                  {t.title}
                </Link>{" "}
                <span className="hint">
                  · due <LocalTime iso={t.dueAt.toISOString()} />
                </span>
              </li>
            ))}
            {!dash.myTasks.length && <li className="hint">Nothing assigned to you.</li>}
          </ul>
        </div>
        <div className="st-card stack" style={{ gap: 10 }}>
          <div className="st-sectionHead" style={{ margin: 0 }}>
            <h2 className="st-h2">Mentions</h2>
            <Link className="text-link" href="/admin/chat">
              Chat
            </Link>
          </div>
          <ul className="stack" style={{ gap: 6, listStyle: "none", padding: 0, margin: 0 }}>
            {dash.mentions.map((m) => (
              <li key={m.id}>
                <Link className="link" href={`/admin/chat?c=${encodeURIComponent(m.channel)}`}>
                  {m.sender}
                </Link>
                <span className="hint">: {m.body.length > 90 ? `${m.body.slice(0, 90)}…` : m.body}</span>
              </li>
            ))}
            {!dash.mentions.length && <li className="hint">No mentions in the last 30 days.</li>}
          </ul>
        </div>
        <div className="st-card stack" style={{ gap: 10 }}>
          <div className="st-sectionHead" style={{ margin: 0 }}>
            <h2 className="st-h2">Pending approvals</h2>
            <span className="hint">{dash.approvals.length}</span>
          </div>
          <ul className="stack" style={{ gap: 6, listStyle: "none", padding: 0, margin: 0 }}>
            {dash.approvals.slice(0, 8).map((a) => (
              <li key={a.kind + a.id}>
                <Link className="link" href={a.href}>
                  {a.title}
                </Link>{" "}
                <span className="hint">· {a.detail}</span>
              </li>
            ))}
            {!dash.approvals.length && <li className="hint">Nothing waiting on you.</li>}
          </ul>
        </div>
        <div className="st-card stack" style={{ gap: 10 }}>
          <div className="st-sectionHead" style={{ margin: 0 }}>
            <h2 className="st-h2">Kits by stage</h2>
            <Link className="text-link" href="/admin/pipeline">
              Board
            </Link>
          </div>
          <ul className="stack" style={{ gap: 6, listStyle: "none", padding: 0, margin: 0 }}>
            {dash.byStage.map((s) => (
              <li key={s.stage} className="row" style={{ justifyContent: "space-between" }}>
                <span>{s.label}</span>
                <span className="st-num">{s.count}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="st-card stack" style={{ gap: 10 }}>
          <div className="st-sectionHead" style={{ margin: 0 }}>
            <h2 className="st-h2">Upcoming deadlines</h2>
            <Link className="text-link" href="/admin/tasks?view=calendar">
              Calendar
            </Link>
          </div>
          <ul className="stack" style={{ gap: 6, listStyle: "none", padding: 0, margin: 0 }}>
            {dash.deadlines.slice(0, 8).map((x) => (
              <li key={x.kind + x.id}>
                <Link className="link" href={x.href}>
                  {x.title}
                </Link>{" "}
                <span className="hint">
                  {x.late ? "· overdue" : "·"} <LocalTime iso={x.due} />
                  {x.who ? ` · ${x.who}` : ""}
                </span>
              </li>
            ))}
            {!dash.deadlines.length && <li className="hint">Nothing due in the next two weeks.</li>}
          </ul>
        </div>
      </section>

      <ul className="st-grid" style={{ listStyle: "none", padding: 0 }}>
        {TILES.filter((t) => can(role, t.perm)).map((t) => {
          const n = t.count ? counts[t.count] : null;
          return (
            <li key={t.href} style={{ display: "contents" }}>
              <Link href={t.href} className="st-tile">
                <span className="st-tileIcon" aria-hidden="true">
                  <Icon name={t.icon} size={19} />
                </span>
                <span className="st-tileTitle">{t.title}</span>
                <span className="st-tileText">{t.text}</span>
                {n !== null && n !== undefined && <span className="st-tileNum">{n}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
