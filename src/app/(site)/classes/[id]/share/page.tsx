import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CodeDisplay } from "@/components/ui/CodeDisplay";
import { Icon } from "@/components/ui/Icon";
import { QrCode } from "@/components/ui/QrCode";
import { requireSchool } from "@/lib/auth/viewer";
import { ownedClass } from "@/lib/classes";
import { env } from "@/lib/env";
import styles from "../../classes.module.css";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = { title: "Join this class", robots: { index: false } };

/**
 * The class code, as big as the screen allows, for the projector or board. Also the printable handout: printing this
 * page gives one sheet with the address, the code and the QR code. The site's header and footer are hidden here.
 */
export default async function ShareClassPage(props: PageProps<"/classes/[id]/share">) {
  const { id } = await props.params;
  const v = await requireSchool(`/classes/${id}/share`);
  const c = await ownedClass(id, v.teacher.id);
  if (!c) notFound();
  const host = env.appUrl().replace(/^https?:\/\//, "");
  const joinUrl = `${env.appUrl()}/join/${c.classCode}`;
  return (
    <div className={styles.projector} data-projector>
      <div className={styles.projectorBar}>
        <Link href={`/classes/${c.id}?tab=students`} className="btn btn-sm">
          <Icon name="back" size={15} /> Back to class
        </Link>
        <PrintButton />
      </div>
      <h1 className={styles.projectorTitle}>Join {c.name}</h1>
      <p className={styles.projectorStep}>
        1. Go to <strong>{host}/join</strong>
      </p>
      <p className={styles.projectorStep}>2. Type this code</p>
      <CodeDisplay code={c.classCode} size="hero" />
      <div className={styles.projectorQr}>
        <QrCode value={joinUrl} size={200} label={`QR code that opens the join page for ${c.name}`} />
        <span>Or scan to join</span>
      </div>
      {c.joinPaused && (
        <p className="alert alert-warning" role="status">
          Joining is paused for this class. Open it again in Settings before students try the code.
        </p>
      )}
    </div>
  );
}
