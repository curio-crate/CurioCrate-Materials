import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { entities } from "@/db/schema";
import { prettyDate } from "@/lib/legal";
import { brand } from "@/config/brand";

/** Every change to Terms or Privacy, newest first. Add a line here with each new version. */
export const LEGAL_CHANGES: { date: string; doc: "terms" | "privacy" | "both"; what: string }[] = [
  { date: "2026-11-11", doc: "both", what: "Rewritten: plain language, student data rules, 30-day refunds, school agreements." },
];

/**
 * Who operates the site (the current default seller, from the database), the effective date, the change log, and a
 * clear "draft for legal review" note until the founders confirm the text (LEGAL_REVIEWED=1).
 */
export async function LegalMeta({ doc, version }: { doc: "terms" | "privacy"; version: string }) {
  const d = await db();
  const [op] = await d.select().from(entities).where(and(eq(entities.isDefault, true), eq(entities.active, true)));
  const changes = LEGAL_CHANGES.filter((c) => c.doc === doc || c.doc === "both");
  return (
    <aside className="card" style={{ padding: 16, margin: "0 0 24px", display: "grid", gap: 6 }} aria-label="About this document">
      {process.env.LEGAL_REVIEWED !== "1" && (
        <p className="alert alert-warning" style={{ margin: 0 }}>
          Draft for legal review. The final text may change before the January 2027 pilot.
        </p>
      )}
      <p style={{ margin: 0 }}>
        <b>Operator:</b> {op ? `${op.legalName}${op.taxStatus === "nonprofit" ? ", a nonprofit" : ""}` : `${brand.shortName}`} · <b>Effective:</b> {prettyDate(version)}
      </p>
      <details>
        <summary>Change history</summary>
        <ul style={{ margin: "6px 0 0" }}>
          {changes.map((c) => (
            <li key={c.date + c.what}>
              {prettyDate(c.date)}: {c.what}
            </li>
          ))}
        </ul>
      </details>
    </aside>
  );
}
