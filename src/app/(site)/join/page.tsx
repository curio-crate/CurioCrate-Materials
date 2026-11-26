import type { Metadata } from "next";
import { SignInPanels } from "@/app/(site)/(account)/signin/SignInPanels";
import { PageHead } from "@/components/ui/PageHead";
import { currentStudent } from "@/lib/classes";

export const metadata: Metadata = { title: "Join your class" };

/** The short address teachers say out loud. Same sign-in panels as /signin, with the class code leading. */
export default async function JoinPage(props: PageProps<"/join">) {
  const sp = await props.searchParams;
  const st = await currentStudent();
  return (
    <div className="container">
      <PageHead center size="h1" eyebrow="Students" title="Join your class." lead="Type the class code your teacher gave you." />
      <p className="hint" style={{ textAlign: "center", maxWidth: 520, margin: "8px auto 0" }}>Under 13? You only ever join through your teacher&apos;s class code: no email, no password, and only a first name or nickname.</p>
      <SignInPanels first="student" next="/dashboard" error={typeof sp.error === "string" ? sp.error : undefined} code={typeof sp.code === "string" ? sp.code : undefined} inClass={st ? { name: st.c.name } : null} />
    </div>
  );
}
