import "server-only";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { entities, organizations, quotes, skus } from "@/db/schema";
import { dollars } from "./store";

type Row = { q: typeof quotes.$inferSelect; entity: typeof entities.$inferSelect; org: typeof organizations.$inferSelect | null; sku: typeof skus.$inferSelect };

/**
 * A quote a school can raise a purchase order against. Black and white, Letter. Everything about the seller comes
 * from the quote's entity (fixed when the quote was made), never from the brand config.
 */
export async function renderQuotePdf({ q, entity, org, sku }: Row) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Quote ${q.number}`);
  doc.setAuthor(entity.legalName);
  const page = doc.addPage([612, 792]);
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const b = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.07, 0.1, 0.11);
  const grey = rgb(0.38, 0.42, 0.44);
  const M = 56;
  let y = 736;
  const text = (s: string, x: number, size = 10, font = f, color = ink) => page.drawText(s, { x, y, size, font, color });
  const right = (s: string, xr: number, size = 10, font = f) => page.drawText(s, { x: xr - font.widthOfTextAtSize(s, size), y, size, font, color: ink });
  const line = () => page.drawLine({ start: { x: M, y: y - 6 }, end: { x: 612 - M, y: y - 6 }, thickness: 0.8, color: ink });

  text("QUOTE", M, 22, b);
  right(q.number, 612 - M, 14, b);
  y -= 22;
  right(`Issued ${q.createdAt.toLocaleDateString("en-US", { dateStyle: "long" })} · valid until ${q.validUntil.toLocaleDateString("en-US", { dateStyle: "long" })}`, 612 - M, 9);
  y -= 30;
  text("From (seller)", M, 9, b, grey);
  text("To", 330, 9, b, grey);
  y -= 14;
  const from = [entity.legalName, ...entity.address.split("\n"), entity.ein ? `EIN ${entity.ein}` : "", entity.supportEmail, entity.taxStatus === "nonprofit" ? "Nonprofit organization" : ""].filter(Boolean);
  const to = [org?.name ?? "School", org?.city && org?.state ? `${org.city}, ${org.state}` : ""].filter(Boolean);
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    if (from[i]) text(from[i], M, 10, i === 0 ? b : f);
    if (to[i]) text(to[i], 330, 10, i === 0 ? b : f);
    y -= 14;
  }
  y -= 18;
  text("Item", M, 9, b);
  right("Qty", 380, 9, b);
  right("Unit", 470, 9, b);
  right("Amount", 612 - M, 9, b);
  line();
  y -= 22;
  if (q.freeUnits > 0) {
    text(`${sku.name} (pilot allocation, no charge)`, M);
    right(String(q.freeUnits), 380);
    right(dollars(0), 470);
    right(dollars(0), 612 - M);
    y -= 18;
  }
  const paid = q.quantity - q.freeUnits;
  if (paid > 0) {
    text(sku.name, M);
    right(String(paid), 380);
    right(dollars(q.unitCents), 470);
    right(dollars(q.subtotalCents), 612 - M);
    y -= 18;
  }
  line();
  y -= 22;
  for (const [label, cents] of [["Subtotal", q.subtotalCents], ["Shipping", q.shippingCents], ["Tax", q.taxCents]] as const) {
    right(label, 470, 10);
    right(dollars(cents), 612 - M, 10);
    y -= 15;
  }
  right("Total due", 470, 12, b);
  right(dollars(q.totalCents), 612 - M, 12, b);
  y -= 36;
  const terms = [
    "Payment terms: net 30 from invoice. Pay by purchase order or card.",
    `To order: send a purchase order referencing ${q.number}, or upload it on the quote page.`,
    "Kits ship when the purchase order is approved. US shipping only.",
    entity.taxStatus === "nonprofit" ? "W-9 available on request or attached to this quote." : "",
    "Kits are for classroom use under an adult's supervision. Students are never charged.",
  ].filter(Boolean);
  for (const t of terms) {
    text(t, M, 9.5);
    y -= 14;
  }
  y -= 30;
  text(`Authorized signer: ${entity.signerName}${entity.signerTitle ? `, ${entity.signerTitle}` : ""}`, M, 10, b);
  y -= 14;
  text(`for ${entity.legalName}`, M, 9.5, f, grey);
  return Buffer.from(await doc.save());
}
