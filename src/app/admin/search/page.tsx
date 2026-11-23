import { requireAdmin } from "@/lib/auth/viewer";
import { teamDirectory } from "@/lib/team/people";
import { StudioHead } from "../StudioHead";
import { SearchApp } from "./SearchApp";

export const metadata = { title: "Search" };

// Full-text search across every conversation you can read, plus Google Drive files attached in the workspace.
export default async function SearchPage(props: PageProps<"/admin/search">) {
  const actor = await requireAdmin();
  const sp = await props.searchParams;
  const people = await teamDirectory();
  return (
    <>
      <StudioHead title="Search" sub="Kits, lessons, to-dos and assets, messages and files in every conversation you can read, and Google Drive files attached in Studio." />
      <SearchApp initial={typeof sp.q === "string" ? sp.q : ""} meId={actor.adminId} people={people.map((p) => ({ id: p.id, name: p.name, avatarKey: p.avatarKey }))} />
    </>
  );
}
