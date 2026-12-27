import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { CHEM_KIT, CHEM_LABS, chemContentSlug } from "@/content/chem-labs";
import { KITS, NGSS_LABELS } from "@/content/kits";
import { CONTENT } from "@/content/lessons";
import { contentItems, kits } from "@/db/schema";
import { ALLOWED_DOMAINS } from "@/lib/domains";
import { labBySlug } from "@/lib/labs";
import { freshDb } from "./helpers/db";

const gate = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/auth/admin", () => ({ getCompanyAdmin: async () => null }));
vi.mock("@/lib/guard", () => ({ gateContent: async () => (gate.open ? { ok: true } : { ok: false, status: 403, reason: "needs_kit" }) }));

const dir = path.join(process.cwd(), "labs", "chemistry");
const open = async (slug: string) => {
  const { GET } = await import("@/app/api/labs/[slug]/app/route");
  return GET({} as NextRequest, { params: Promise.resolve({ slug }) });
};

describe("chemistry labs: the list", () => {
  it("has 18 labs, each with its file, a lesson-list entry and a page", () => {
    expect(CHEM_LABS.map((l) => l.number)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(fs.readdirSync(dir).sort()).toEqual(CHEM_LABS.map((l) => l.file));
    for (const l of CHEM_LABS) {
      expect(labBySlug(l.slug), l.slug).toMatchObject({ title: l.title, kit: CHEM_KIT, contentSlug: chemContentSlug(l.slug) });
      expect(CONTENT.find((c) => c.slug === chemContentSlug(l.slug)), l.slug).toMatchObject({ type: "lab", labSlug: l.slug, kit: CHEM_KIT });
    }
  });

  it("only the first lab is free", () => {
    expect(CHEM_LABS.filter((l) => CONTENT.find((c) => c.slug === chemContentSlug(l.slug))!.tier === "free").map((l) => l.number)).toEqual([1]);
  });

  it("every standard it names has a plain-words label", () => {
    const codes = [...KITS.find((k) => k.slug === CHEM_KIT)!.ngss, ...CHEM_LABS.flatMap((l) => l.ngss)];
    expect(codes.filter((c) => !NGSS_LABELS[c])).toEqual([]);
  });

  it("loads nothing from a domain schools haven't been told about, and links only to labs that exist", () => {
    const listed = new Set([...ALLOWED_DOMAINS.map((d) => d.domain), "www.w3.org"]);
    for (const l of CHEM_LABS) {
      const html = fs.readFileSync(path.join(dir, l.file), "utf8");
      const hosts = [...html.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1].toLowerCase());
      expect(hosts.filter((h) => !listed.has(h)), l.file).toEqual([]);
      const next = /"next":\{"href":"([^"]+)"/.exec(html)?.[1];
      expect(next, l.file).toBe(CHEM_LABS[l.number]?.file);
    }
  });
});

describe("chemistry labs: who gets the file", () => {
  beforeEach(async () => {
    gate.open = false;
    await freshDb();
  });

  it("anyone gets the free lab; a locked lab needs access", async () => {
    const free = await open(CHEM_LABS[0].slug);
    expect(free.status).toBe(200);
    expect(free.headers.get("content-type")).toMatch(/^text\/html/);
    expect(Buffer.from(await free.arrayBuffer()).equals(fs.readFileSync(path.join(dir, CHEM_LABS[0].file)))).toBe(true);

    expect((await open(CHEM_LABS[1].slug)).status).toBe(403);
    gate.open = true;
    expect((await open(CHEM_LABS[1].slug)).status).toBe(200);
  });

  it("knows only the chemistry labs", async () => {
    gate.open = true;
    for (const slug of ["luminol-limit", "nope", "../../package.json"]) expect((await open(slug)).status, slug).toBe(404);
  });

  it("the free lab follows its kit: hidden while the kit is a draft", async () => {
    const d = await freshDb();
    expect(await d.select().from(contentItems).innerJoin(kits, eq(kits.id, contentItems.kitId)).where(eq(kits.slug, CHEM_KIT))).toHaveLength(19);
    await d.update(kits).set({ status: "draft" }).where(eq(kits.slug, CHEM_KIT));
    expect((await open(CHEM_LABS[0].slug)).status).toBe(403);
  });
});
