import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/ui/PageHead";
import { safeNext } from "@/lib/auth/flow";
import { getViewer } from "@/lib/auth/viewer";
import { currentStudent } from "@/lib/classes";
import { currentLearner } from "@/lib/students";
import { SignInPanels } from "./SignInPanels";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Sign in" };

/** The single sign-in page. Signed-in people are sent straight to their own home; nobody picks a destination. */
export default async function SignInPage(props: PageProps<"/signin">) {
  const sp = await props.searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : undefined);
  if (await getViewer()) redirect(next);
  if (await currentLearner()) redirect("/student");
  const st = await currentStudent();
  const first = sp.as === "student" ? "student" : sp.as === "teacher" || typeof sp.next === "string" ? "teacher" : "student";
  return (
    <div className="container">
      <PageHead center size="h1" eyebrow="Sign in" title={`Welcome to ${brand.shortName}.`} lead="Students join with a class code. Teachers sign in with their school account." />
      <SignInPanels first={first} next={next} error={typeof sp.error === "string" ? sp.error : undefined} code={typeof sp.code === "string" ? sp.code : undefined} inClass={st ? { name: st.c.name } : null} />
    </div>
  );
}
