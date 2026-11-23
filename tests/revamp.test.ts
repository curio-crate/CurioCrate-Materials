import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import * as s from "@/db/schema";
import { classProgress, cleanStudentName, createClass, joinClass, lookupClass, markProgress, progressFor, saveLabRun, setAssigned, studentLabel, unmarkDone, updateClass } from "@/lib/classes";
import { features } from "@/lib/features";
import { freshDb } from "./helpers/db";
import { content, makeTeacher } from "./helpers/factory";

beforeAll(async () => {
  await freshDb();
});
afterEach(() => {
  features.studentNames = false;
});

describe("student names (first name + last initial)", () => {
  it("accepts a first name and one initial, and nothing else", () => {
    expect(cleanStudentName("maya", "r")).toBe("Maya R.");
    expect(cleanStudentName("  José ", "Ñ.")).toBe("José Ñ.");
    expect(cleanStudentName("Mary-Kate", "o")).toBe("Mary-Kate O.");
    expect(cleanStudentName("maya", "rivera")).toBeNull(); // a full surname is refused
    expect(cleanStudentName("maya@school.org", "r")).toBeNull();
    expect(cleanStudentName("123", "r")).toBeNull();
    expect(cleanStudentName("", "r")).toBeNull();
    expect(cleanStudentName("a".repeat(21), "r")).toBeNull();
  });

  it("stores no name while the feature is off, or in a nicknames-only class", async () => {
    const t = await makeTeacher();
    const cls = await createClass(t.id, t.orgId!, "Names off");
    const a = await joinClass(cls.classCode, "Maya R.");
    expect(a && !a.full && a.session.displayName).toBeNull();

    features.studentNames = true;
    const b = await joinClass(cls.classCode, "Leo T.");
    expect(b && !b.full && b.session.displayName).toBe("Leo T.");
    expect(studentLabel(b && !b.full ? b.session : { nickname: "x" }, cls)).toBe("Leo T.");

    await updateClass(cls.id, { nicknamesOnly: true });
    const c = await joinClass(cls.classCode, "Ana G.");
    expect(c && !c.full && c.session.displayName).toBeNull();
    // A nicknames-only class never shows a name, even one stored before the switch.
    expect(studentLabel({ nickname: "Calm Heron", displayName: "Leo T." }, { nicknamesOnly: true })).toBe("Calm Heron");
  });
});

describe("joining", () => {
  it("lookup shows the class and teacher before joining; paused classes refuse new students", async () => {
    const t = await makeTeacher();
    const cls = await createClass(t.id, t.orgId!, "Period 5");
    const found = await lookupClass(cls.classCode.toLowerCase());
    expect(found).toMatchObject({ name: "Period 5", code: cls.classCode, full: false, paused: false });
    expect(await lookupClass("ABC")).toBeNull();

    await updateClass(cls.id, { joinPaused: true });
    expect(await joinClass(cls.classCode)).toMatchObject({ full: true, paused: true });
    await updateClass(cls.id, { joinPaused: false });
    expect(await joinClass(cls.classCode)).toMatchObject({ full: false });
  });
});

describe("progress", () => {
  it("records opened and done per student; a saved lab result finishes an assigned lab", async () => {
    const t = await makeTeacher();
    const cls = await createClass(t.id, t.orgId!, "Progress");
    const lesson = await content("luminol-a1-why-it-glows");
    const lab = await content("luminol-limit-lab");
    await setAssigned(cls.id, lesson.id, true);
    await setAssigned(cls.id, lab.id, true);
    const j = await joinClass(cls.classCode);
    if (!j || j.full) throw new Error("join failed");
    const sid = j.session.id;

    await markProgress(sid, cls.id, lesson.id, false);
    expect((await progressFor(sid)).get(lesson.id)).toBe("opened");
    await markProgress(sid, cls.id, lesson.id, true);
    await markProgress(sid, cls.id, lesson.id, false); // opening again never undoes "done"
    expect((await progressFor(sid)).get(lesson.id)).toBe("done");
    await unmarkDone(sid, lesson.id);
    expect((await progressFor(sid)).get(lesson.id)).toBe("opened");

    await saveLabRun("luminol-limit", { limit: 4 }, { classId: cls.id, studentSessionId: sid });
    expect((await classProgress(cls.id)).get(sid)?.get(lab.id)?.state).toBe("done");

    // Removing the student removes their progress.
    const d = await db();
    await d.delete(s.studentSessions).where(eq(s.studentSessions.id, sid));
    expect((await progressFor(sid)).size).toBe(0);
  });
});
