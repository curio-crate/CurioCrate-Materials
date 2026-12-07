/*
 * Who may reach which Curie.AI capability (docs/curie-ai/plan.pdf, "Account types and access"). Pure: no session,
 * no database. The gateway resolves the actor from the session, then asks this table. The browser never picks a
 * role or a model.
 */

export type AccountType = "student" | "teacher" | "school_admin" | "staff" | "guest";

export type Capability =
  | "integrator.lesson" // Gemini small: kits for one lesson
  | "integrator.yearplan" // Gemini large: year plan to weekly kits
  | "integrator.schedules.read" // read-only kit schedules of the school's teachers (ordering)
  | "integrator.catalog.edit" // Studio: edit the kit catalog
  | "tutor.chat" // a learner in a class with the Tutor on
  | "tutor.preview" // a teacher previewing what their class sees
  | "tutor.test" // staff test mode
  | "questions.read" // home screen questions from the cache
  | "questions.review" // staff: draft, spot-check and approve batches
  | "ai.admin"; // staff: kill switches, metering

const MATRIX: Record<AccountType, readonly Capability[]> = {
  student: ["tutor.chat", "questions.read"],
  teacher: ["integrator.lesson", "integrator.yearplan", "tutor.preview", "questions.read"],
  school_admin: ["integrator.schedules.read", "questions.read"],
  staff: ["integrator.lesson", "integrator.yearplan", "integrator.schedules.read", "integrator.catalog.edit", "tutor.test", "questions.read", "questions.review", "ai.admin"],
  guest: ["questions.read"],
};

export function allowed(type: AccountType, cap: Capability) {
  return MATRIX[type].includes(cap);
}

/** Which question audience an account type reads from the cache. Guests and admins see fixed or sample sets. */
export function questionAudience(type: AccountType): "student" | "teacher" | "admin" | "guest" | "staff" {
  return type === "school_admin" ? "admin" : type;
}

/** The actor as the gateway sees it. Never carries a name or email. */
export type Actor = {
  type: AccountType;
  /** Opaque key for quotas and metering: "t:<teacherId>", "s:<staffId>", or an HMAC for learners. */
  key: string;
  orgId: string | null;
  teacherId?: string;
  /** The teacher is their school's (or district's) admin: also gets the read-only school schedule view. */
  isOrgAdmin?: boolean;
  /** Learners: the class they reached Curie through (class-code session). */
  classId?: string;
  /** Learners: the class-code session id (legacy curie_messages column). Never sent to a model. */
  sessionId?: string;
  staffId?: string;
};

/** Effective capability, including the teacher-who-is-also-school-admin case. */
export function actorCan(a: Actor, cap: Capability) {
  if (allowed(a.type, cap)) return true;
  return a.type === "teacher" && !!a.isOrgAdmin && allowed("school_admin", cap);
}
