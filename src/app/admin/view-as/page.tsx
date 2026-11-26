import { eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, organizations, teachers } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/viewer";
import { classesFor } from "@/lib/classes";
import { accessReasons } from "@/lib/plan-sales";
import { getProfile } from "@/lib/profiles";
import { dollars, quotesForOrg } from "@/lib/store";
import styles from "../admin.module.css";

export const metadata = { title: "View as a teacher" };

/**
 * What one teacher's account looks like, for support: read-only, and every look is in the audit log. Counts only,
 * never student names. Staff can't act as the teacher from here.
 */
export default async function ViewAsPage(props: PageProps<"/admin/view-as">) {
  const a = await requireAdmin("teachers");
  const sp = await props.searchParams;
  const email = typeof sp.email === "string" ? sp.email.trim().toLowerCase() : "";
  const d = await db();
  const [t] = email ? await d.select().from(teachers).where(eq(teachers.email, email)) : [];
  if (t) await d.insert(auditLog).values({ actorAdminId: a.adminId, actorEmail: a.email, action: "admin.view_as", targetType: "teacher", targetId: t.id, orgId: t.orgId, details: {} });
  const [org] = t?.orgId ? await d.select().from(organizations).where(eq(organizations.id, t.orgId)) : [];
  const [profile, classes, reasons, quotes] = t ? await Promise.all([getProfile(t.id), classesFor(t.id), t.orgId ? accessReasons(t.id, t.orgId) : [], t.orgId ? quotesForOrg(t.orgId) : []]) : [null, [], [], []];
  return (
    <>
      <h1 className={`h2 ${styles.title}`}>View as a teacher</h1>
      <p className="muted">Read-only. Every view is recorded in the audit log.</p>
      <form method="get" style={{ display: "flex", gap: 8, margin: "12px 0 20px" }}>
        <label className="sr-only" htmlFor="email">
          Teacher email
        </label>
        <input id="email" name="email" type="email" defaultValue={email} placeholder="teacher@school.org" className="input" style={{ maxWidth: 340 }} required />
        <button className="btn btn-solid">Look up</button>
      </form>
      {email && !t && <p className="alert alert-warning">No teacher with that email.</p>}
      {t && (
        <div style={{ display: "grid", gap: 16, maxWidth: 820 }}>
          <section className="card" style={{ padding: 18 }}>
            <h2 className="h3">{t.name}</h2>
            <p>
              {t.email} · {profile ? `${profile.role} (${profile.orgKind})` : "role not given"} · {org ? `${org.name}${t.isOrgAdmin ? " · school admin" : ""}${t.membership === "pending" ? " · waiting for approval" : ""}` : "no school yet"} · last seen {t.lastSeenAt?.toLocaleDateString() ?? "never"}
            </p>
          </section>
          <section className="card" style={{ padding: 18 }}>
            <h2 className="h3">Access</h2>
            <ul>
              {reasons.length ? reasons.map((r, i) => <li key={i}>{r.what}: {r.why}{r.until ? `, until ${r.until.toLocaleDateString()}` : ", for good"}</li>) : <li>Free lessons only</li>}
            </ul>
          </section>
          <section className="card" style={{ padding: 18 }}>
            <h2 className="h3">Classes</h2>
            <ul>
              {classes.length ? classes.map(({ c, students }) => <li key={c.id}>{c.name} · {students} students · code {c.classCode}</li>) : <li>No classes</li>}
            </ul>
          </section>
          <section className="card" style={{ padding: 18 }}>
            <h2 className="h3">School orders</h2>
            <ul>
              {quotes.length ? quotes.map((q) => <li key={q.id}>{q.number} · {q.quantity} · {dollars(q.totalCents)} · {q.status}</li>) : <li>None</li>}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
