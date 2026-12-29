import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/ui/PageHead";
import { studentResetValid } from "@/lib/students";
import { ResetForm } from "./ResetForm";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPage(props: PageProps<"/student/reset">) {
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : "";
  const ok = t && (await studentResetValid(t));
  return (
    <div className="container" style={{ maxWidth: 520 }}>
      <PageHead center size="h2" eyebrow="Students" title="Choose a new password" />
      {ok ? (
        <ResetForm token={t} />
      ) : (
        <p className="alert alert-warning">
          That link has expired or was already used. <Link href="/student/forgot">Ask for a new one</Link>.
        </p>
      )}
    </div>
  );
}
