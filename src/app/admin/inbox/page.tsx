import { redirect } from "next/navigation";

// The Inbox became the Activity feed (PR 1d).
export default function InboxPage() {
  redirect("/admin/activity");
}
