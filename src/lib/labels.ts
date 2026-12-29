import "server-only";
import bwipjs from "bwip-js/node";
import QRCode from "qrcode";
import { brand } from "@/config/brand";

/*
 * Kit box labels, 10 per US Letter page (2 × 5, 4" × 2", the common Avery 5163 / 8163 size). Each label has:
 *   - the serial as a Code 128 barcode, for scanning at packing (Studio → Quotes → Pack takes any USB scanner);
 *   - with a code: a QR that opens the activation page with the code filled in, and the code in large type.
 * Codes are stored hashed, so labels with codes can only be printed when the batch is made. Serial-only labels can
 * be reprinted any time.
 */

export type Label = { serial: string; product: string; batch: string; code?: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function barcode(serial: string) {
  return bwipjs.toSVG({ bcid: "code128", text: serial, height: 9, scale: 2, includetext: true, textxalign: "center", textsize: 9 });
}

export async function labelSheet(labels: Label[], opts: { appUrl: string; title: string }) {
  const cells = await Promise.all(
    labels.map(async (l) => {
      const url = l.code ? `${opts.appUrl}/redeem?code=${encodeURIComponent(l.code)}` : null;
      const qr = url ? await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }) : "";
      return `<li class="label${l.code ? "" : " serialOnly"}">
  <div class="top"><span class="brand">${esc(brand.shortName)}</span><span class="product">${esc(l.product)}</span></div>
  <div class="mid">
    ${l.code ? `<div class="qr" role="img" aria-label="QR code: activate this kit">${qr}</div><div class="code"><span>Activate at ${esc(opts.appUrl.replace(/^https?:\/\//, ""))}/redeem</span><strong>${esc(l.code)}</strong></div>` : ""}
  </div>
  <div class="bar" role="img" aria-label="Serial ${esc(l.serial)}">${barcode(l.serial)}</div>
  <div class="foot">Batch ${esc(l.batch)}</div>
</li>`;
    }),
  );
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)}</title>
<style>
  @page { size: letter; margin: 0.5in 0.19in; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #000; background: #fff; }
  .toolbar { display: flex; gap: 12px; align-items: center; padding: 14px 18px; border-bottom: 1px solid #ddd; font-size: 14px; }
  .toolbar button { padding: 8px 16px; border-radius: 8px; border: 0; background: #1670d4; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .toolbar .warn { color: #8a5a00; }
  ul { list-style: none; margin: 0 auto; padding: 0; display: grid; grid-template-columns: repeat(2, 4in); grid-auto-rows: 2in; column-gap: 0.14in; width: 8.14in; }
  .label { display: grid; grid-template-rows: auto 1fr auto auto; padding: 0.1in 0.14in; overflow: hidden; break-inside: avoid; outline: 1px dashed #ccc; }
  .top { display: flex; justify-content: space-between; gap: 8px; font-size: 9pt; }
  .brand { font-weight: 800; }
  .mid { display: flex; align-items: center; gap: 0.12in; min-height: 0; }
  .qr { width: 0.85in; height: 0.85in; flex: none; }
  .qr svg { width: 100%; height: 100%; }
  .code span { display: block; font-size: 7pt; color: #333; }
  .code strong { display: block; font-family: ui-monospace, Menlo, monospace; font-size: 15pt; letter-spacing: 0.04em; }
  .bar svg { height: 0.42in; width: auto; max-width: 100%; display: block; margin: 0 auto; }
  .foot { font-size: 6.5pt; color: #555; text-align: right; }
  .serialOnly { grid-template-rows: auto 1fr auto; align-items: center; }
  .serialOnly .bar svg { height: 0.75in; }
  @media print { .toolbar { display: none; } .label { outline: none; } }
</style></head><body>
<div class="toolbar"><button onclick="window.print()">Print labels</button><span>${labels.length} label${labels.length === 1 ? "" : "s"} · 10 per Letter page (4" × 2", Avery 5163)</span>${labels.some((l) => l.code) ? '<span class="warn">Print now: the codes can’t be shown again.</span>' : ""}</div>
<ul>${cells.join("")}</ul>
</body></html>`;
}
