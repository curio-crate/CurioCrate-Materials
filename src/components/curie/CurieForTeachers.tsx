import { getViewer } from "@/lib/auth/viewer";
import { CurieOnPage } from "./CurieOnPage";

/** Curie's corner button, for signed-in teachers with a school only (never students or visitors). */
export async function CurieForTeachers() {
  const v = await getViewer();
  return v?.org ? <CurieOnPage /> : null;
}
