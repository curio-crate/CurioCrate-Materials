import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { labelSheet } from "@/lib/labels";

vi.mock("server-only", () => ({}));

describe("kit box labels", () => {
  it("print a serial barcode, an activation QR and the code on each label; serial-only labels have no code", async () => {
    const html = await labelSheet(
      [
        { serial: "LMN-000001", code: "LMN-ABCD-EFGH-JKMN", product: "Luminol Forensics Kit", batch: "2027-01" },
        { serial: "LMN-000002", product: "Luminol Forensics Kit", batch: "2027-01" },
      ],
      { appUrl: "https://materials.curiocrate.org", title: "Kit labels 2027-01" },
    );
    expect(html).toContain("LMN-ABCD-EFGH-JKMN");
    expect(html).toContain('aria-label="Serial LMN-000001"');
    expect(html.match(/<svg/g)!.length).toBe(3); // two barcodes + one QR
    expect(html).toContain("serialOnly");
    expect(html).toContain("Print now: the codes");
    if (process.env.LABELS_OUT) fs.writeFileSync(process.env.LABELS_OUT, html);
  });
});
