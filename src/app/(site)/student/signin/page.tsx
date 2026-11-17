import { redirect } from "next/navigation";
import { currentLearner } from "@/lib/students";

// Student accounts now sign in on the one sign-in page. This address is kept so old links and bookmarks still work.
export default async function StudentSigninPage() {
  redirect((await currentLearner()) ? "/student" : "/signin?as=student#student-title");
}
