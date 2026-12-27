import type { Metadata } from "next";
import { PageHead } from "@/components/ui/PageHead";
import { requireSchool } from "@/lib/auth/viewer";
import { contentHref, isShipped, kitContent, listAllContent, listKits, TYPE_LABEL } from "@/lib/content";
import { viewerAccess } from "@/lib/viewer-grants";
import { LibraryBrowser, type LibraryItem } from "./LibraryBrowser";
import { CurieForTeachers } from "@/components/curie/CurieForTeachers";

export const metadata: Metadata = { title: "Library" };

/**
 * Every lesson, lab, video, handout and training across the kits, in one place. Search and four filters (kit, type,
 * standard, time) narrow it instantly. Locked items stay visible, so a teacher can see what activating a kit adds.
 */
export default async function LibraryPage(props: PageProps<"/library">) {
  await requireSchool("/library");
  const sp = await props.searchParams;
  const [kits, access] = await Promise.all([listKits(), viewerAccess()]);
  const perKit = await Promise.all(kits.map(async (k) => ({ kit: k, items: (await kitContent(k.id)).filter(isShipped) })));
  const items: LibraryItem[] = perKit.flatMap(({ kit, items }) => {
    const slugById = new Map(items.map((c) => [c.id, c.slug]));
    return items
      .filter((c) => !c.parentId || c.type === "pdf" || c.type === "video")
      .map((c) => ({
        id: c.id,
        title: c.title,
        summary: c.summary,
        type: c.type,
        typeLabel: TYPE_LABEL[c.type],
        minutes: c.minutes,
        kitSlug: kit.slug,
        kitName: kit.shortName,
        cap: kit.accent,
        ngss: c.ngss,
        href: contentHref(c, c.parentId ? slugById.get(c.parentId) : undefined),
        locked: access.state(c) !== "open",
        order: c.sortOrder,
      }));
  });
  // Published Playground labs that don't belong to a kit get a group of their own.
  const loose = (await listAllContent()).filter((c) => !c.kitId && !c.parentId && c.type === "lab" && isShipped(c));
  for (const c of loose)
    items.push({ id: c.id, title: c.title, summary: c.summary, type: c.type, typeLabel: TYPE_LABEL[c.type], minutes: c.minutes, kitSlug: "labs", kitName: "No kit needed", cap: "", ngss: c.ngss, href: contentHref(c), locked: access.state(c) !== "open", order: c.sortOrder });
  return (
    <div className="container-wide">
      <CurieForTeachers />
      <PageHead eyebrow="Library" size="h1" title="Find a lesson" lead="Every lesson, lab, video and handout from your kits. Type what you're teaching, or narrow it down below." />
      <LibraryBrowser items={items} kits={[
          ...kits.map((k) => ({ slug: k.slug, name: k.shortName, fullName: k.name, cap: k.accent, grades: k.gradeBand, owned: access.grants.subscription || access.grants.kitIds.has(k.id), soon: k.status !== "available" })),
          ...(loose.length ? [{ slug: "labs", name: "No kit needed", fullName: "Labs without a kit", cap: "", grades: "", owned: false, soon: false, noKit: true }] : []),
        ]} initialQuery={typeof sp.q === "string" ? sp.q : ""} initialKit={typeof sp.kit === "string" ? sp.kit : ""} />
    </div>
  );
}
