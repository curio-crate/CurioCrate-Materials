import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHead } from "@/components/ui/PageHead";
import { safeNext } from "@/lib/auth/flow";
import { requireTeacher } from "@/lib/auth/viewer";
import { greetingName } from "@/lib/names";
import { getProfile } from "@/lib/profiles";
import { pilotSchoolsForEmail } from "@/lib/pilot";
import { emailDomain, isPublicEmailDomain } from "@/lib/teachers";
import styles from "../account.module.css";
import { OnboardingForms } from "./OnboardingForms";
import { WelcomeStep } from "./WelcomeStep";

export const metadata: Metadata = { title: "Your school" };

export default async function OnboardingPage(props: PageProps<"/onboarding">) {
  const sp = await props.searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : undefined);
  const v = await requireTeacher(`/onboarding?next=${encodeURIComponent(next)}`);
  if (v.org) redirect(next);
  const domain = emailDomain(v.teacher.email);
  const profile = await getProfile(v.teacher.id);
  if (!profile)
    return (
      <div className="container">
        <div className={styles.wide}>
          <PageHead center size="h1" eyebrow={`Welcome, ${greetingName(v.teacher.name)} · Step 1 of 2`} title="I am a…" />
          <WelcomeStep next={next} />
          <p className={styles.later}>
            <Link href="/" className="text-link">
              Not now, back to the home page
            </Link>
          </p>
        </div>
      </div>
    );
  const pilotSchools = await pilotSchoolsForEmail(v.teacher.email);
  const where = profile.orgKind === "district" ? "district" : profile.orgKind === "afterschool" ? "program" : profile.orgKind === "other" ? "organization" : "school";
  return (
    <div className="container">
      <div className={styles.wide}>
        <PageHead
          center
          size="h1"
          eyebrow={`Welcome, ${greetingName(v.teacher.name)} · Step 2 of 2`}
          title={`Which ${where}?`}
          lead={`Your kits belong to your ${where}, so colleagues share them.`}
        />
        {pilotSchools.length > 0 && (
          <div className={styles.pilotPick}>
            <p className="eyebrow">{pilotSchools[0].program}</p>
            <p>Your district is in the pilot. Tap your school:</p>
            <div className={styles.pilotList}>
              {pilotSchools.map((p) => (
                <Link key={p.code} href={`/pilot/${p.code}`} className="btn btn-lg">
                  {p.name}
                </Link>
              ))}
            </div>
          </div>
        )}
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
