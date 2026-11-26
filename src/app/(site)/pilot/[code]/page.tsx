import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { getViewer } from "@/lib/auth/viewer";
import { schoolByInvite } from "@/lib/pilot";
import styles from "../../order/[slug]/order.module.css";
import { joinPilotAction } from "./actions";

export const metadata: Metadata = { title: "Join the pilot" };

/** A pilot school's invite link: one tap to join the school, with its kits and plan already attached. */
export default async function PilotInvitePage(props: PageProps<"/pilot/[code]">) {
  const [{ code }, sp] = await Promise.all([props.params, props.searchParams]);
  const hit = await schoolByInvite(code);
  if (!hit) notFound();
  const v = await getViewer();
  const here = `/pilot/${hit.school.inviteCode}`;
  return (
    <div className="container">
      <div className={styles.card}>
        { }
        <Image src="/kits/luminol-flatlay.webp" alt="" width={1608} height={1120} sizes="(max-width: 600px) 92vw, 490px" priority className={styles.photo} />
        <p className="eyebrow">{hit.program.name}</p>
        <h1 className="h2">Join {hit.org.name}</h1>
        <ul className={styles.facts} style={{ display: "grid", gap: 6, padding: 0, listStyle: "none" }}>
          <li>
            <Icon name="check" size={14} /> {hit.school.freeUnits} Luminol kits for your school, free
          </li>
          <li>
            <Icon name="check" size={14} /> The Luminol unit and full online lab, ready
          </li>
          <li>
            <Icon name="check" size={14} /> No kit codes to type
          </li>
        </ul>
        {typeof sp.error === "string" && <p className="alert alert-danger">{sp.error}</p>}
        {!v ? (
          <Link href={`/signin?as=teacher&next=${encodeURIComponent(here)}`} className="btn btn-solid btn-lg">
            Sign in with your school account <Icon name="arrow" size={16} />
          </Link>
        ) : v.org?.id === hit.org.id ? (
          <Link href="/dashboard" className="btn btn-solid btn-lg">
            You&rsquo;re in. Go to my home <Icon name="arrow" size={16} />
          </Link>
        ) : (
          <form action={joinPilotAction} style={{ display: "grid", gap: 12 }}>
            <input type="hidden" name="code" value={hit.school.inviteCode} />
            <label style={{ display: "flex", gap: 8, alignItems: "start" }}>
              <input type="checkbox" name="agree" required /> I agree to the <Link href="/terms">Terms of Use</Link> and <Link href="/privacy">Privacy Policy</Link>.
            </label>
            <button type="submit" className="btn btn-solid btn-lg">
              Join {hit.org.name} <Icon name="arrow" size={16} />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
