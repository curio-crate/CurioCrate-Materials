import Link from "next/link";
import { PageHead } from "@/components/ui/PageHead";
import { brand } from "@/config/brand";

/** Signed in, but the Playground isn't turned on for this account. */
export function NoAccess() {
  return (
    <div className="container">
      <PageHead eyebrow="Playground" size="h1" title="The Playground isn't turned on for your account" lead={`It's where designers build and test online chemistry labs for ${brand.shortName}. ${brand.shortName} turns it on for each designer. If you should have it, ask your ${brand.shortName} contact and give them the email you sign in with.`}>
        <p style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 20 }}>
          <Link href="/dashboard" className="btn btn-solid">
            Back to home
          </Link>
          <Link href="/library" className="btn">
            Find a lab to teach
          </Link>
        </p>
      </PageHead>
    </div>
  );
}
