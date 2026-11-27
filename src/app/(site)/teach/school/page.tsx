import type { Metadata } from "next";
import { count, eq } from "drizzle-orm";
import { CopyCode } from "@/app/(site)/dashboard/CopyCode";
import { SchoolMembers } from "@/app/(site)/dashboard/SchoolMembers";
import { CheckinForm, OperatorForm } from "@/app/(site)/dashboard/SchoolForms";
import { db } from "@/db";
import { teachers } from "@/db/schema";
import { requireSchool } from "@/lib/auth/viewer";
import { checkinDue } from "@/lib/pilot-metrics";
import { operatorNoticeFor } from "@/lib/separation";
import styles from "../teach.module.css";
import { CurieOnPage } from "@/components/curie/CurieOnPage";

export const metadata: Metadata = { title: "My school" };

/** My school (avatar menu): the join code for colleagues, approvals for admins, and the rare school notices. */
export default async function SchoolPage() {
  const v = await requireSchool("/teach/school");
  const d = await db();
  const [[{ n }], due, notice] = await Promise.all([d.select({ n: count() }).from(teachers).where(eq(teachers.orgId, v.org.id)), checkinDue(v.teacher.id), v.teacher.isOrgAdmin ? operatorNoticeFor(v.org.id) : null]);
  return (
    <div className={styles.wrap} style={{ maxWidth: 760 }}>
      <CurieOnPage />
      <h1 className="h2">{v.org.name}</h1>
      <p className="muted">
        {n} teacher{n === 1 ? "" : "s"}
        {v.teacher.isOrgAdmin ? " · you're a school admin" : ""}
      </p>
      {notice && (
        <div id="operator">
          <OperatorForm notice={notice} />
        </div>
      )}
      {due && <CheckinForm />}
      <section className={styles.next} style={{ marginTop: 16 }}>
        <h2 className={styles.sideTitle}>Invite colleagues</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          They join {v.org.name} with this code{v.teacher.isOrgAdmin ? "; you approve each one" : ""}.
        </p>
        <CopyCode code={v.org.joinCode} />
      </section>
      <div style={{ marginTop: 16 }}>
        <SchoolMembers v={v} />
      </div>
    </div>
  );
}
