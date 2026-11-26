import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/ui/PageHead";
import { safeNext } from "@/lib/auth/flow";
import { requireTeacher } from "@/lib/auth/viewer";
import { greetingName } from "@/lib/names";
import { emailDomain, isPublicEmailDomain } from "@/lib/teachers";
import styles from "../account.module.css";
import { OnboardingForms } from "./OnboardingForms";

export const metadata: Metadata = { title: "Your school" };

export default async function OnboardingPage(props: PageProps<"/onboarding">) {
  const sp = await props.searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : undefined);
  const v = await requireTeacher(`/onboarding?next=${encodeURIComponent(next)}`);
  if (v.org) redirect(next);
  const domain = emailDomain(v.teacher.email);
  return (
    <div className="container">
      <div className={styles.wide}>
        <PageHead
          center
          size="h1"
          eyebrow={`Welcome, ${greetingName(v.teacher.name)}`}
          title="Which school"
          accent="do you teach at?"
          lead="Your kits belong to your school, so colleagues share them."
        />
        <OnboardingForms next={next} domain={isPublicEmailDomain(domain) ? null : domain} />
        <p className={styles.later}>
          <Link href="/" className="text-link">
            Not now, back to the home page
          </Link>
        </p>
      </div>
    </div>
  );
}
