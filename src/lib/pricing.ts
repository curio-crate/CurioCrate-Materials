// Price math shared by the server (quotes) and the browser (the live total on the order page). Pure, tested.

/**
 * Free units come first (up to what the program has left for this school), the rest are paid at the price book's
 * unit price, and a program can cap paid units per school.
 */
export function priceOrder(input: { quantity: number; unitCents: number; freeLeft: number; paidCapLeft: number | null; taxBps?: number; shippingCents?: number }) {
  const quantity = Math.max(0, Math.floor(input.quantity));
  const freeUnits = Math.min(quantity, Math.max(0, input.freeLeft));
  let paidUnits = quantity - freeUnits;
  const capped = input.paidCapLeft !== null && paidUnits > input.paidCapLeft;
  if (input.paidCapLeft !== null) paidUnits = Math.min(paidUnits, Math.max(0, input.paidCapLeft));
  const subtotalCents = paidUnits * input.unitCents;
  const taxCents = Math.round((subtotalCents * (input.taxBps ?? 0)) / 10_000);
  const shippingCents = input.shippingCents ?? 0;
  return { quantity: freeUnits + paidUnits, freeUnits, paidUnits, capped, unitCents: input.unitCents, subtotalCents, taxCents, shippingCents, totalCents: subtotalCents + taxCents + shippingCents };
}

export const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Who one unit is for (DECISIONS D11): one student, one lab group of N, or a class set of N. */
export type Serves = "student" | "group" | "class_set";
export function servesLabel(serves: string, size: number | null, item: "kit" | "refill" = "kit") {
  const unit = item === "refill" ? "refill" : "kit";
  if (serves === "group") return `One ${unit} = one lab group${size ? ` of ${size}` : ""}`;
  if (serves === "class_set") return `One ${unit} = one class set${size ? ` (${size} students)` : ""}`;
  return `One ${unit} = one student`;
}
/** How many units a class of N students needs. */
export function unitsFor(students: number, serves: string, size: number | null) {
  const n = Math.max(1, Math.floor(students));
  if (serves === "group") return Math.ceil(n / Math.max(1, size ?? 4));
  if (serves === "class_set") return Math.ceil(n / Math.max(1, size ?? 35));
  return n;
}
