import { currentStudent, isAssigned } from "@/lib/classes";
import { getContent } from "@/lib/content";
import { json } from "@/lib/http";

/** Has this student's teacher switched on the unit's screen (the answer) for their class yet? */
export async function GET() {
  const st = await currentStudent();
  if (!st) return json({ unlocked: true });
  const key = await getContent("luminol-unit-screen");
  return json({ unlocked: !key || (await isAssigned(st.c.id, [key.id])) });
}
