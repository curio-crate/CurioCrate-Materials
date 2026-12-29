import { sql } from "drizzle-orm";
import {
  date,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Issue, LabSpec } from "../lib/lab-studio/spec";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const orgType = pgEnum("org_type", ["school", "district"]);
export const teacherRole = pgEnum("teacher_role", ["teacher", "support", "admin"]);
export const contentType = pgEnum("content_type", ["lab", "instructions", "video", "pdf", "training", "interactive", "manual"]);
export const tier = pgEnum("tier", ["free", "kit_owner", "subscription"]);
export const orderSource = pgEnum("order_source", ["card", "purchase_order", "distributor", "manual"]);
export const codeStatus = pgEnum("code_status", ["active", "redeemed", "void"]);
export const entitlementKind = pgEnum("entitlement_kind", ["kit", "subscription"]);

// ---------- Organizations & teachers ----------

export const organizations = pgTable(
  "organizations",
  {
    id: id(),
    name: text("name").notNull(),
    type: orgType("type").notNull().default("school"),
    parentId: uuid("parent_id"), // a school's district
    emailDomain: text("email_domain"), // verified domain: teachers with this domain auto-join
    joinCode: text("join_code").notNull(), // colleagues join the school with this code (no second kit code)
    city: text("city"),
    state: text("state"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("organizations_join_code_idx").on(t.joinCode), index("organizations_parent_idx").on(t.parentId)],
);

export const teachers = pgTable(
  "teachers",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    role: teacherRole("role").notNull().default("teacher"),
    isOrgAdmin: boolean("is_org_admin").notNull().default(false),
    // "pending" = joined with the school's join code and waiting for the school admin to approve.
    // Pending teachers get no school-wide access, so a leaked join code unlocks nothing.
    membership: text("membership").notNull().default("active"),
    // Version of the Terms of Use the teacher agreed to (src/lib/terms.ts), and when.
    termsVersion: text("terms_version"),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("teachers_email_idx").on(t.email), index("teachers_org_idx").on(t.orgId)],
);

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: id(),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // google | clever | classlink
    providerAccountId: text("provider_account_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("auth_accounts_provider_idx").on(t.provider, t.providerAccountId), index("auth_accounts_teacher_idx").on(t.teacherId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256 of the cookie token; the raw token is never stored
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipHash: text("ip_hash"), // keyed hash of the sign-in IP (never the IP itself), for sharing alerts
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_teacher_idx").on(t.teacherId)],
);

// ---------- Company (Studio) accounts: username + password only ----------

export const adminUsers = pgTable(
  "admin_users",
  {
    id: id(),
    username: text("username").notNull(),
    name: text("name").notNull(),
    email: text("email"), // people added by email sign in with it (or their username)
    // one of STUDIO_ROLES in src/lib/auth/roles.ts (admin, product, head_/director_ of production or curriculum, team)
    role: text("role").notNull().default("admin"),
    avatarKey: text("avatar_key"), // profile picture in storage (avatars/…), shown in chat, the sidebar and Team
    passwordHash: text("password_hash").notNull(), // scrypt:<saltHex>:<hashHex>
    active: boolean("active").notNull().default(true),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("admin_users_username_idx").on(t.username), uniqueIndex("admin_users_email_idx").on(t.email)],
);

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: text("id").primaryKey(), // sha256 of the random session id inside the signed cookie
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("admin_sessions_admin_idx").on(t.adminId)],
);

// ---------- Kits & content ----------

export const kits = pgTable(
  "kits",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    code: text("code").notNull(),
    gradeBand: text("grade_band").notNull(),
    gradeMin: integer("grade_min").notNull(),
    gradeMax: integer("grade_max").notNull(),
    tagline: text("tagline").notNull(),
    description: text("description").notNull(),
    // draft = just created by a Product Officer and still being built by Curriculum (hidden from teachers);
    // available / in_development = published
    status: text("status").notNull().default("available"),
    kind: text("kind").notNull().default("physical"), // physical | online
    accent: text("accent").notNull().default("lum"),
    inTheBox: jsonb("in_the_box").$type<string[]>().notNull().default([]),
    skills: jsonb("skills").$type<string[]>().notNull().default([]),
    ngss: text("ngss").array().notNull().default(sql`'{}'::text[]`),
    sortOrder: integer("sort_order").notNull().default(0),
    // Kit development pipeline (Phase 3): stage, an owner and a due date per stage, the spec, and for a physical kit
    // its online version (an online kit) on the teacher platform.
    stage: text("stage").notNull().default("idea"),
    stageOwners: jsonb("stage_owners").$type<Record<string, string>>().notNull().default({}),
    stageDue: jsonb("stage_due").$type<Record<string, string>>().notNull().default({}),
    spec: jsonb("spec").$type<Record<string, string>>().notNull().default({}),
    onlineKitId: uuid("online_kit_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("kits_slug_idx").on(t.slug), uniqueIndex("kits_code_idx").on(t.code)],
);

/** A physical kit's parts and components, with pricing (Studio only; teachers see names as "In the box"). */
export const kitParts = pgTable(
  "kit_parts",
  {
    id: id(),
    kitId: uuid("kit_id")
      .notNull()
      .references(() => kits.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    quantity: integer("quantity").notNull().default(1), // per kit
    unitCostCents: integer("unit_cost_cents"),
    supplier: text("supplier"),
    supplierUrl: text("supplier_url"),
    notes: text("notes"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("kit_parts_kit_idx").on(t.kitId)],
);

export const kitVersions = pgTable(
  "kit_versions",
  {
    id: id(),
    kitId: uuid("kit_id")
      .notNull()
      .references(() => kits.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    notes: text("notes"),
    isCurrent: boolean("is_current").notNull().default(true),
    // Bill of materials frozen when the version was cut (never changed afterwards) and its rolled-up cost.
    bom: jsonb("bom").$type<BomLine[]>(),
    costCents: integer("cost_cents"),
    unpriced: integer("unpriced"),
    createdById: uuid("created_by_id"),
    releasedAt: timestamp("released_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("kit_versions_kit_version_idx").on(t.kitId, t.version)],
);

export type BomLine = { name: string; quantity: number; unitCostCents: number | null; supplier: string | null; supplierUrl: string | null; notes: string | null };

export type Block =
  | { type: "p"; text: string }
  | { type: "h"; text: string }
  | { type: "steps"; items: string[] }
  | { type: "list"; items: string[] }
  | { type: "materials"; items: string[] }
  | { type: "callout"; tone: "safety" | "tip" | "teacher"; title: string; text: string }
  | { type: "explain"; prompt: string }
  | { type: "table"; head: string[]; rows: string[][] };

export type Cue = { start: number; end: number; text: string };

export const contentItems = pgTable(
  "content_items",
  {
    id: id(),
    kitId: uuid("kit_id").references(() => kits.id, { onDelete: "cascade" }), // null only for general training
    kitVersionId: uuid("kit_version_id").references(() => kitVersions.id, { onDelete: "set null" }),
    parentId: uuid("parent_id"), // resources (pdf/video/lab) attached to a lesson
    slug: text("slug").notNull(),
    type: contentType("type").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    requiredTier: tier("required_tier").notNull(),
    isSample: boolean("is_sample").notNull().default(false),
    minutes: integer("minutes"),
    ngss: text("ngss").array().notNull().default(sql`'{}'::text[]`),
    body: jsonb("body").$type<Block[]>().notNull().default([]),
    section: text("section"), // e.g. manual section "A.3"
    // Lesson materials added in Studio: training_video | demo | manual | teacher_manual | file
    materialKind: text("material_kind"),
    sortOrder: integer("sort_order").notNull().default(0),
    // Files & media (keys into storage / video provider; never public URLs)
    fileKey: text("file_key"),
    fileName: text("file_name"),
    fileBytes: integer("file_bytes"),
    videoAssetId: text("video_asset_id"),
    videoDurationSec: integer("video_duration_sec"),
    captions: jsonb("captions").$type<Cue[]>(),
    labSlug: text("lab_slug"),
    // Interactive (HTML/JS) lessons: storage prefix of the unpacked package and its start page
    packageKey: text("package_key"),
    packageEntry: text("package_entry"),
    mediaStatus: text("media_status"), // studio uploads: processing | ready | failed
    // Curriculum review (Phase 4): draft | review | approved | published. Only published lessons reach teachers and
    // students; items created before the workflow are published. Sections are the structured lesson editor's source.
    state: text("state").notNull().default("published"),
    sections: jsonb("sections").$type<Record<string, string>>(),
    createdById: uuid("created_by_id"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("content_items_slug_idx").on(t.slug),
    index("content_items_kit_idx").on(t.kitId),
    index("content_items_parent_idx").on(t.parentId),
  ],
);

// ---------- Orders, codes, entitlements ----------

export const orders = pgTable(
  "orders",
  {
    id: id(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    source: orderSource("source").notNull(),
    reference: text("reference"), // PO number, distributor invoice or Stripe checkout session id
    customerName: text("customer_name"),
    customerEmail: text("customer_email"),
    notes: text("notes"),
    createdByTeacherId: uuid("created_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("orders_source_reference_idx").on(t.source, t.reference)],
);

export const orderLines = pgTable("order_lines", {
  id: id(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  kitId: uuid("kit_id")
    .notNull()
    .references(() => kits.id),
  quantity: integer("quantity").notNull(),
});

export const redemptionCodes = pgTable(
  "redemption_codes",
  {
    id: id(),
    code: text("code").notNull(), // normalized: no dashes, uppercase
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    kitId: uuid("kit_id")
      .notNull()
      .references(() => kits.id),
    status: codeStatus("status").notNull().default("active"),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    redeemedByTeacherId: uuid("redeemed_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    redeemedOrgId: uuid("redeemed_org_id").references(() => organizations.id, { onDelete: "set null" }),
    reissuedFromId: uuid("reissued_from_id"),
    voidReason: text("void_reason"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("redemption_codes_code_idx").on(t.code), index("redemption_codes_order_idx").on(t.orderId)],
);

export const entitlements = pgTable(
  "entitlements",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "cascade" }), // set = individual subscription
    kind: entitlementKind("kind").notNull(),
    kitId: uuid("kit_id").references(() => kits.id),
    plan: text("plan"),
    source: text("source").notNull(), // redemption | manual | stripe | purchase_order
    sourceRef: text("source_ref"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }), // null = never expires (kit access)
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason"),
    createdAt: createdAt(),
  },
  (t) => [index("entitlements_org_idx").on(t.orgId), uniqueIndex("entitlements_source_ref_idx").on(t.source, t.sourceRef)],
);

// ---------- Usage, audit ----------

export const videoPlaybacks = pgTable(
  "video_playbacks",
  {
    id: id(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "cascade" }),
    classId: uuid("class_id"),
    rendition: text("rendition").notNull().default("auto"),
    secondsWatched: integer("seconds_watched").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    lastBeatAt: timestamp("last_beat_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("video_playbacks_org_idx").on(t.orgId, t.startedAt)],
);

export const contentViews = pgTable(
  "content_views",
  {
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }).notNull().defaultNow(),
    views: integer("views").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.teacherId, t.contentId] }), index("content_views_org_idx").on(t.orgId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorTeacherId: uuid("actor_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    actorEmail: text("actor_email"),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    actorAdminId: uuid("actor_admin_id"), // the Studio account that did it (Phase 5)
    createdAt: createdAt(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt)],
);

// ---------- Phase 2: classes, anonymous students, labs ----------

export const classes = pgTable(
  "classes",
  {
    id: id(),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    classCode: text("class_code").notNull(),
    curieEnabled: boolean("curie_enabled").notNull().default(false),
    curieDailyLimit: integer("curie_daily_limit").notNull().default(200),
    // true = students in this class are only ever shown by their generated nickname (no names asked at join)
    nicknamesOnly: boolean("nicknames_only").notNull().default(false),
    // true = the class code and link stop letting new students in; students already in the class stay
    joinPaused: boolean("join_paused").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("classes_code_idx").on(t.classCode), index("classes_teacher_idx").on(t.teacherId)],
);

export const classAssignments = pgTable(
  "class_assignments",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.classId, t.contentId] })],
);

/**
 * A student's device in a class. No email, birthday or photo. `displayName` is a first name and last initial
 * ("Maya R."), asked at join only when student names are switched on (features.studentNames) and the class isn't
 * nicknames-only; otherwise it stays null and the generated nickname is all there is.
 */
export const studentSessions = pgTable(
  "student_sessions",
  {
    id: id(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    nickname: text("nickname").notNull(), // generated from a fixed word list, never typed by the student
    displayName: text("display_name"),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("student_sessions_token_idx").on(t.tokenHash), index("student_sessions_class_idx").on(t.classId)],
);

/**
 * A free student account (ages 13 and up only; younger students use a class code). Holds the minimum needed to
 * sign in: email, password hash, a nickname generated from fixed word lists, and the birth year from the age screen.
 * No name, school, photo or free text.
 */
export const studentAccounts = pgTable(
  "student_accounts",
  {
    id: id(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    nickname: text("nickname").notNull(),
    birthYear: integer("birth_year").notNull(),
    termsVersion: text("terms_version").notNull(),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull().defaultNow(),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("student_accounts_email_idx").on(t.email)],
);

export const studentAccountSessions = pgTable(
  "student_account_sessions",
  {
    id: id(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => studentAccounts.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("student_account_sessions_token_idx").on(t.tokenHash), index("student_account_sessions_account_idx").on(t.accountId)],
);

/** Where a class student is with one assigned item: opened it, or finished it. Deleted with the student or the class. */
export const studentProgress = pgTable(
  "student_progress",
  {
    studentSessionId: uuid("student_session_id")
      .notNull()
      .references(() => studentSessions.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.studentSessionId, t.contentId] }), index("student_progress_class_idx").on(t.classId)],
);

export const labRuns = pgTable(
  "lab_runs",
  {
    id: id(),
    labSlug: text("lab_slug").notNull(),
    classId: uuid("class_id").references(() => classes.id, { onDelete: "cascade" }),
    studentSessionId: uuid("student_session_id").references(() => studentSessions.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "cascade" }),
    data: jsonb("data").$type<Record<string, number | string | boolean | number[]>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("lab_runs_class_idx").on(t.classId)],
);

// ---------- Phase 3: Curie.AI, subscriptions ----------

export const curieMessages = pgTable(
  "curie_messages",
  {
    id: id(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    studentSessionId: uuid("student_session_id").references(() => studentSessions.id, { onDelete: "cascade" }),
    contentSlug: text("content_slug"),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    flagged: text("flagged"), // why a message was refused / redirected
    createdAt: createdAt(),
  },
  (t) => [index("curie_messages_class_idx").on(t.classId, t.createdAt)],
);

export const curieUsage = pgTable(
  "curie_usage",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.classId, t.day] })],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "cascade" }),
    plan: text("plan").notNull(),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id").notNull(),
    status: text("status").notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("subscriptions_stripe_idx").on(t.stripeSubscriptionId)],
);

export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Studio team: chat, notifications, to-dos, Recently deleted ----------

export type Mention = { kind: "user" | "group" | "channel" | "here"; id?: string; handle?: string };

/**
 * One chat message. `channel` is "all", "curriculum", "production" (open to every Studio account) or
 * "dm:<idA>:<idB>" (the two account ids in sorted order; only those two can read it). `updated_at` moves on send,
 * delete and restore, so clients poll for "everything changed since" and stay in step.
 */
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: id(),
    channel: text("channel").notNull(),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    body: text("body").notNull().default(""),
    fileKey: text("file_key"),
    fileName: text("file_name"),
    fileBytes: integer("file_bytes"),
    isImage: boolean("is_image").notNull().default(false),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    // Threads: replies carry the root message id. Edits keep history in message_edits.
    parentId: uuid("parent_id"),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    replyCount: integer("reply_count").notNull().default(0),
    lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
    mentions: jsonb("mentions").$type<Mention[]>().notNull().default([]),
    links: jsonb("links").$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chat_messages_channel_idx").on(t.channel, t.createdAt), index("chat_messages_updated_idx").on(t.channel, t.updatedAt), index("chat_messages_parent_idx").on(t.parentId)],
);

/** How far each person has read each channel (for unread badges). */
export const chatReads = pgTable(
  "chat_reads",
  {
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.channel] })],
);

/** Inbox items: to-dos assigned and done, new kits (curriculum), sign-ins and security risks (admins). */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // task_assigned | task_done | task_overdue | kit_created | login | security
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_recipient_idx").on(t.recipientId, t.createdAt)],
);

/** A to-do a head (or admin) gives a director. The director's whole department can see it. */
export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    department: text("department").notNull(), // the assignee's department: curriculum | production
    assigneeId: uuid("assignee_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    assignedById: uuid("assigned_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("open"), // open | done
    doneAt: timestamp("done_at", { withTimezone: true }),
    overdueNotifiedAt: timestamp("overdue_notified_at", { withTimezone: true }),
    // Phase 3: a to-do can belong to a kit or a lesson and start on a day (for the timeline).
    kitId: uuid("kit_id").references(() => kits.id, { onDelete: "set null" }),
    contentId: uuid("content_id").references(() => contentItems.id, { onDelete: "set null" }),
    startAt: timestamp("start_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("tasks_assignee_idx").on(t.assigneeId), index("tasks_department_idx").on(t.department, t.status)],
);

/** A to-do can't be marked done while a to-do it depends on is open. */
export const taskDependencies = pgTable(
  "task_dependencies",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    dependsOnId: uuid("depends_on_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.dependsOnId] })],
);

/**
 * Recently deleted (admins only). A deleted lesson/file keeps a copy of its rows here (its stored files stay in
 * storage) until an admin restores it, deletes it forever, or `purge_after` passes. A deleted chat message is
 * hidden (deleted_at) and listed here the same way.
 */
export const trash = pgTable(
  "trash",
  {
    id: id(),
    kind: text("kind").notNull(), // content | message
    title: text("title").notNull(),
    detail: text("detail").notNull().default(""),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    deletedById: uuid("deleted_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    deletedByName: text("deleted_by_name").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
    purgeAfter: timestamp("purge_after", { withTimezone: true }).notNull(),
  },
  (t) => [index("trash_deleted_idx").on(t.deletedAt)],
);

// ---------- Workspace (docs/workspace/00-audit.md): channels, live events, presence ----------

/**
 * A conversation. The id is text so the three original public channels ("all", "curriculum", "production") and the
 * one-to-one chats ("dm:<idA>:<idB>") keep their ids, and every message and read marker written before the
 * workspace existed still belongs to its conversation. New channels and group chats get a random uuid as id.
 * kind: public (anyone in Studio can read and join) | private (members only) | dm (two people) | group (3+ people).
 */
export const channels = pgTable(
  "channels",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    topic: text("topic").notNull().default(""),
    purpose: text("purpose").notNull().default(""),
    createdById: uuid("created_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("channels_kind_idx").on(t.kind, t.name)],
);

/** Who is in a channel. Public channels are readable by everyone; a row there means "joined" (listed, counted). */
export const channelMembers = pgTable(
  "channel_members",
  {
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // owner | member
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.adminId] }), index("channel_members_admin_idx").on(t.adminId)],
);

/**
 * Live events (the outbox). Every change others must see at once is written here in the same transaction as the
 * change. Browsers hold a server-sent event stream that reads rows after their cursor, limited to the scopes they may
 * see: "channel:<id>" for members, "user:<id>" for one person, "all" for everyone. Rows older than a day are pruned.
 */
export const wsEvents = pgTable(
  "ws_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    scope: text("scope").notNull(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("ws_events_scope_idx").on(t.scope, t.id), index("ws_events_created_idx").on(t.createdAt)],
);

/** Who is around. Touched by each person's event stream; "online" means seen in the last 70 seconds. */
export const presence = pgTable("presence", {
  adminId: uuid("admin_id")
    .primaryKey()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("auto"), // auto | away (set by the person)
  statusText: text("status_text").notNull().default(""),
  dndUntil: timestamp("dnd_until", { withTimezone: true }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * User groups for @mentions and quick invites ("@kit-team"). Handle is lowercase, unique, letters/digits/dashes.
 * The two departments are not groups: @curriculum and @production are resolved from roles.
 */
export const userGroups = pgTable(
  "user_groups",
  {
    id: id(),
    handle: text("handle").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    createdById: uuid("created_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("user_groups_handle_idx").on(t.handle)],
);

export const userGroupMembers = pgTable(
  "user_group_members",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => userGroups.id, { onDelete: "cascade" }),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.adminId] }), index("user_group_members_admin_idx").on(t.adminId)],
);

// ---------- Workspace: message details (PR 1c) ----------

export const messageEdits = pgTable(
  "message_edits",
  {
    id: id(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    body: text("body").notNull(), // the body before this edit
    editedById: uuid("edited_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("message_edits_message_idx").on(t.messageId)],
);

/** Files on a message (a message can carry several). The first file of old messages lives on chat_messages itself. */
export const messageFiles = pgTable(
  "message_files",
  {
    id: id(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    fileBytes: integer("file_bytes"),
    isImage: boolean("is_image").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("message_files_message_idx").on(t.messageId)],
);

export const reactions = pgTable(
  "reactions",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.adminId, t.emoji] })],
);

export const pins = pgTable(
  "pins",
  {
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    pinnedById: uuid("pinned_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.messageId] })],
);

/** Saved items: a person's private list of messages to come back to. */
export const savedItems = pgTable(
  "saved_items",
  {
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.messageId] })],
);

/** Channel bookmarks: links kept at the top of a channel (the kit's spec, the lab's Drive folder, ...). */
export const channelBookmarks = pgTable(
  "channel_bookmarks",
  {
    id: id(),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    createdById: uuid("created_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("channel_bookmarks_channel_idx").on(t.channelId)],
);

/** Cached previews of links in messages: workspace records (kit, lesson, task, channel) and outside pages. */
export const linkPreviews = pgTable("link_previews", {
  url: text("url").primaryKey(),
  kind: text("kind").notNull(), // external | kit | lesson | task | channel | drive
  refId: text("ref_id"),
  title: text("title"),
  description: text("description"),
  image: text("image"),
  site: text("site"),
  ok: boolean("ok").notNull().default(true),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Workspace: notifications, scheduling, huddles (PR 1d-1g) ----------

/** Per-person, per-channel notification level: all | mentions | nothing; optionally muted until a time. */
export const channelSettings = pgTable(
  "channel_settings",
  {
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    level: text("level").notNull().default("all"),
    mutedUntil: timestamp("muted_until", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.adminId, t.channelId] })],
);

/** How a person wants to hear about things outside the open tab. */
export const notifyPrefs = pgTable("notify_prefs", {
  adminId: uuid("admin_id")
    .primaryKey()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  push: boolean("push").notNull().default(true),
  digest: text("digest").notNull().default("daily"), // off | daily | hourly
  timeZone: text("time_zone").notNull().default("America/New_York"),
  quietStart: integer("quiet_start"), // hour 0-23, local; null = no quiet hours
  quietEnd: integer("quiet_end"),
  lastDigestAt: timestamp("last_digest_at", { withTimezone: true }),
});

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_idx").on(t.endpoint), index("push_subscriptions_admin_idx").on(t.adminId)],
);

export const scheduledMessages = pgTable(
  "scheduled_messages",
  {
    id: id(),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    body: text("body").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    messageId: uuid("message_id"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("scheduled_messages_due_idx").on(t.dueAt)],
);

export const reminders = pgTable(
  "reminders",
  {
    id: id(),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => chatMessages.id, { onDelete: "cascade" }),
    text: text("text").notNull().default(""),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("reminders_due_idx").on(t.dueAt)],
);

export const huddles = pgTable(
  "huddles",
  {
    id: id(),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    startedById: uuid("started_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    participants: jsonb("participants").$type<string[]>().notNull().default([]),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [index("huddles_channel_idx").on(t.channelId)],
);

// ---------- Workspace: Google Drive (Phase 2) ----------

/** One Google connection per Studio account (drive.file scope). The refresh token is encrypted (src/lib/google/tokens.ts). */
export const googleConnections = pgTable("google_connections", {
  adminId: uuid("admin_id")
    .primaryKey()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  googleSub: text("google_sub").notNull(),
  email: text("email").notNull(),
  name: text("name").notNull().default(""),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  accessToken: text("access_token"),
  accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
  scope: text("scope").notNull().default(""),
  folderId: text("folder_id"),
  folderName: text("folder_name"),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Cached Drive metadata. Never the file bytes. */
export const driveFiles = pgTable("drive_files", {
  id: text("id").primaryKey(), // Google file id
  name: text("name").notNull(),
  mimeType: text("mime_type").notNull().default(""),
  iconLink: text("icon_link"),
  thumbnailLink: text("thumbnail_link"),
  webViewLink: text("web_view_link"),
  ownerName: text("owner_name"),
  ownerEmail: text("owner_email"),
  modifiedTime: timestamp("modified_time", { withTimezone: true }),
  status: text("status").notNull().default("ok"), // ok | no_access | missing
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Where a Drive file is attached: message:<id>, kit:<id>, lesson:<id>, task:<id>, channel:<id>. */
export const driveAttachments = pgTable(
  "drive_attachments",
  {
    id: id(),
    fileId: text("file_id")
      .notNull()
      .references(() => driveFiles.id, { onDelete: "cascade" }),
    target: text("target").notNull(),
    attachedById: uuid("attached_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("drive_attachments_target_idx").on(t.target), uniqueIndex("drive_attachments_unique_idx").on(t.fileId, t.target)],
);

// ---------- Workspace Phase 3-4: kit pipeline, records, comments, curriculum review, assets ----------

/** Every stage move of a kit (forward through a gate, or back). */
export const kitStageHistory = pgTable(
  "kit_stage_history",
  {
    id: id(),
    kitId: uuid("kit_id")
      .notNull()
      .references(() => kits.id, { onDelete: "cascade" }),
    fromStage: text("from_stage"),
    toStage: text("to_stage").notNull(),
    byId: uuid("by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("kit_stage_history_kit_idx").on(t.kitId, t.createdAt)],
);

/** Approval of the gate at the end of a stage. Revoked when the kit moves back into that stage. */
export const kitApprovals = pgTable(
  "kit_approvals",
  {
    id: id(),
    kitId: uuid("kit_id")
      .notNull()
      .references(() => kits.id, { onDelete: "cascade" }),
    stage: text("stage").notNull(),
    approverId: uuid("approver_id").references(() => adminUsers.id, { onDelete: "set null" }),
    note: text("note").notNull().default(""),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("kit_approvals_kit_idx").on(t.kitId, t.stage)],
);

/** The shared asset library: videos, images and diagrams in storage, with a small thumbnail for images. */
export const assets = pgTable(
  "assets",
  {
    id: id(),
    kind: text("kind").notNull(), // image | diagram | video | document
    name: text("name").notNull(),
    alt: text("alt").notNull().default(""),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull().default(0),
    originalBytes: integer("original_bytes"),
    width: integer("width"),
    height: integer("height"),
    durationSec: integer("duration_sec"),
    thumbKey: text("thumb_key"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    createdById: uuid("created_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("assets_created_idx").on(t.createdAt)],
);

/** Linked files on a kit or lesson: Google Drive (or other) links and library assets. */
export const recordLinks = pgTable(
  "record_links",
  {
    id: id(),
    targetType: text("target_type").notNull(), // kit | lesson
    targetId: uuid("target_id").notNull(),
    kind: text("kind").notNull(), // drive | asset
    title: text("title").notNull(),
    url: text("url"),
    assetId: uuid("asset_id").references(() => assets.id, { onDelete: "cascade" }),
    createdById: uuid("created_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("record_links_target_idx").on(t.targetType, t.targetId), index("record_links_asset_idx").on(t.assetId)],
);

/** Discussion on a kit, and inline review comments on a lesson (anchor = the section commented on). */
export const comments = pgTable(
  "comments",
  {
    id: id(),
    targetType: text("target_type").notNull(), // kit | lesson
    targetId: uuid("target_id").notNull(),
    anchor: text("anchor"),
    authorId: uuid("author_id").references(() => adminUsers.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("comments_target_idx").on(t.targetType, t.targetId, t.createdAt)],
);

/** A lesson's review history: draft -> review -> approved -> published (and back). */
export const contentReviews = pgTable(
  "content_reviews",
  {
    id: id(),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    fromState: text("from_state").notNull(),
    toState: text("to_state").notNull(),
    byId: uuid("by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("content_reviews_content_idx").on(t.contentId, t.createdAt)],
);

/**
 * Who a signed-in adult is, from the sign-up personalization page: their role and what kind of organization they're
 * with. A NEW table beside `teachers` (DECISIONS D9: existing tables are never altered). No student data.
 */
export const teacherProfiles = pgTable("teacher_profiles", {
  teacherId: uuid("teacher_id")
    .primaryKey()
    .references(() => teachers.id, { onDelete: "cascade" }),
  // teacher | principal | district | afterschool | other
  role: text("role").notNull(),
  // school | district | afterschool | other
  orgKind: text("org_kind").notNull(),
  // free text, only when orgKind is afterschool or other (a school or district comes from the onboarding step)
  orgName: text("org_name"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// =====================================================================================
// Store and pilot (brief v2, Phase 1). All NEW tables beside the existing ones (DECISIONS D9). Money is integer cents.
// Every quote records its seller entity when it is created; that never changes.
// =====================================================================================

/** Who sells and who signs: Connect Key Foundation (pilot) and the company (after separation). */
export const entities = pgTable("entities", {
  id: id(),
  key: text("key").notNull(), // ckf | company
  legalName: text("legal_name").notNull(),
  displayName: text("display_name").notNull(),
  address: text("address").notNull().default(""),
  ein: text("ein").notNull().default(""),
  taxStatus: text("tax_status").notNull(), // nonprofit | for_profit
  supportEmail: text("support_email").notNull().default(""),
  stripeKeyEnv: text("stripe_key_env").notNull().default(""), // name of the env var holding this entity's Stripe key
  stripeWebhookEnv: text("stripe_webhook_env").notNull().default(""),
  termsVersion: text("terms_version").notNull().default(""),
  privacyVersion: text("privacy_version").notNull().default(""),
  signerName: text("signer_name").notNull().default(""),
  signerTitle: text("signer_title").notNull().default(""),
  w9FileKey: text("w9_file_key"),
  isDefault: boolean("is_default").notNull().default(false),
  active: boolean("active").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("entities_key_idx").on(t.key)]);

export const priceBooks = pgTable("price_books", {
  id: id(),
  key: text("key").notNull(), // list | pilot-2027 | founding
  name: text("name").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("price_books_key_idx").on(t.key)]);

/** Something we sell: a kit, a refill or a subscription. */
export const skus = pgTable("skus", {
  id: id(),
  key: text("key").notNull(), // LMN-KIT, LMN-REFILL
  kind: text("kind").notNull(), // kit | refill | subscription
  kitId: uuid("kit_id").references(() => kits.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  unit: text("unit").notNull().default("kit"),
  // Who one unit is for (DECISIONS D11): student | group | class_set, with the group or class size. Set in Studio.
  serves: text("serves").notNull().default("student"),
  servesSize: integer("serves_size"),
  hazardNotes: text("hazard_notes").notNull().default(""),
  sdsFileKey: text("sds_file_key"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("skus_key_idx").on(t.key)]);

export const priceBookPrices = pgTable("price_book_prices", {
  priceBookId: uuid("price_book_id").notNull().references(() => priceBooks.id, { onDelete: "cascade" }),
  skuId: uuid("sku_id").notNull().references(() => skus.id, { onDelete: "cascade" }),
  unitCents: integer("unit_cents").notNull(),
}, (t) => [uniqueIndex("price_book_prices_idx").on(t.priceBookId, t.skuId)]);

/** A pilot or promotion: who sells, which prices, what each school gets free, and when ordering is open. */
export const programs = pgTable("programs", {
  id: id(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  entityId: uuid("entity_id").notNull().references(() => entities.id),
  priceBookId: uuid("price_book_id").notNull().references(() => priceBooks.id),
  skuId: uuid("sku_id").notNull().references(() => skus.id),
  freePerSchool: integer("free_per_school").notNull().default(0),
  maxPaidPerSchool: integer("max_paid_per_school").notNull().default(0),
  planGrant: text("plan_grant"), // e.g. school
  // Teachers signing in with this email domain see the program's schools to join (e.g. abcusd.us). [CONFIRM]
  emailDomain: text("email_domain"),
  planUntil: timestamp("plan_until", { withTimezone: true }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  orderOpensAt: timestamp("order_opens_at", { withTimezone: true }).notNull(),
  orderClosesAt: timestamp("order_closes_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("programs_key_idx").on(t.key)]);

/** A school in a program, with its invite code and its free allocation (and how much of it is used). */
export const programSchools = pgTable("program_schools", {
  programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  inviteCode: text("invite_code").notNull(),
  freeUnits: integer("free_units").notNull(),
  freeUsed: integer("free_used").notNull().default(0),
  paidOrdered: integer("paid_ordered").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("program_schools_idx").on(t.programId, t.orgId), uniqueIndex("program_schools_invite_idx").on(t.inviteCode)]);

/** A quote a school can raise a PO against. Lines are fixed once created; status moves forward only. */
export const quotes = pgTable("quotes", {
  id: id(),
  number: text("number").notNull(),
  entityId: uuid("entity_id").notNull().references(() => entities.id),
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
  programId: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "set null" }),
  skuId: uuid("sku_id").notNull().references(() => skus.id),
  quantity: integer("quantity").notNull(),
  freeUnits: integer("free_units").notNull().default(0),
  unitCents: integer("unit_cents").notNull(),
  subtotalCents: integer("subtotal_cents").notNull(),
  shippingCents: integer("shipping_cents").notNull().default(0),
  taxCents: integer("tax_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull(),
  payment: text("payment").notNull(), // po | card
  status: text("status").notNull().default("sent"), // sent | po_received | approved | cancelled
  validUntil: timestamp("valid_until", { withTimezone: true }).notNull(),
  poNumber: text("po_number"),
  poFileKey: text("po_file_key"),
  approvedByAdminId: uuid("approved_by_admin_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
  // Payment (card via the seller's Stripe Checkout, or a Stripe invoice after a PO) and fulfilment.
  paidAt: timestamp("paid_at", { withTimezone: true }),
  stripeSessionId: text("stripe_session_id"),
  invoiceId: text("invoice_id"),
  invoiceUrl: text("invoice_url"),
  packedAt: timestamp("packed_at", { withTimezone: true }),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  carrier: text("carrier"),
  tracking: text("tracking"),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("quotes_number_idx").on(t.number), index("quotes_org_idx").on(t.orgId)]);

/**
 * One physical kit box. Its activation code is stored only as a SHA-256 hash; the code itself is shown once, when
 * staff export the batch's lid labels. Packing links a box to an order and a school.
 */
export const kitUnits = pgTable("kit_units", {
  id: id(),
  serial: text("serial").notNull(),
  codeHash: text("code_hash").notNull(),
  batch: text("batch").notNull(),
  skuId: uuid("sku_id").notNull().references(() => skus.id),
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
  quoteId: uuid("quote_id").references(() => quotes.id, { onDelete: "set null" }),
  status: text("status").notNull().default("in_stock"), // in_stock | packed | shipped | delivered | active
  activatedByTeacherId: uuid("activated_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("kit_units_serial_idx").on(t.serial), uniqueIndex("kit_units_code_idx").on(t.codeHash), index("kit_units_quote_idx").on(t.quoteId)]);

/** A pilot teacher's 4-question check-in after running the lab (brief §4.4). Teacher-level; no student data. */
export const pilotCheckins = pgTable("pilot_checkins", {
  id: id(),
  teacherId: uuid("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
  programId: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
  ran: boolean("ran").notNull(),
  setupMinutes: integer("setup_minutes"),
  broke: text("broke").notNull().default(""),
  wouldBuy: text("would_buy").notNull(), // yes | maybe | no
  createdAt: createdAt(),
}, (t) => [index("pilot_checkins_org_idx").on(t.orgId)]);

/** Server-side analytics events (brief §9): teacher and school ids only, never student content. */
export const events = pgTable("events", {
  id: id(),
  name: text("name").notNull(),
  teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "set null" }),
  orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
  props: jsonb("props").notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index("events_name_idx").on(t.name, t.createdAt), index("events_org_idx").on(t.orgId)]);

/**
 * A school's signed documents with a seller: the pilot agreement, a data privacy agreement (CA-NDPA), or acceptance of
 * that seller's terms (e.g. the company's, after separation day). Records which version, who signed, and when.
 */
export const agreements = pgTable("agreements", {
  id: id(),
  orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  entityId: uuid("entity_id").notNull().references(() => entities.id),
  kind: text("kind").notNull(), // pilot | dpa | terms
  version: text("version").notNull().default(""),
  decision: text("decision").notNull().default("accepted"), // accepted | declined
  signerName: text("signer_name").notNull().default(""),
  signerTitle: text("signer_title").notNull().default(""),
  signedByTeacherId: uuid("signed_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
  fileKey: text("file_key"),
  createdAt: createdAt(),
}, (t) => [index("agreements_org_idx").on(t.orgId, t.kind)]);

/** Fixed-window rate limits shared by every server instance: key = bucket + client, hits in the current window. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  hits: integer("hits").notNull().default(0),
});

/** Studio staff two-step sign-in (TOTP authenticator app). The secret is encrypted; a used code can't be reused. */
export const adminMfa = pgTable("admin_mfa", {
  adminId: uuid("admin_id")
    .primaryKey()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  secretEnc: text("secret_enc").notNull(),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  lastStep: integer("last_step").notNull().default(0),
  createdAt: createdAt(),
});

// ---------- Teacher v2 (docs/TEACHER_AUDIT.md): the Teach screen, School Orders, Curie for teachers ----------

/** Where a class is in a unit: when the teacher plans to teach a lesson, and when they marked it taught. */
export const classLessonPlan = pgTable(
  "class_lesson_plan",
  {
    classId: uuid("class_id").notNull().references(() => classes.id, { onDelete: "cascade" }),
    contentId: uuid("content_id").notNull().references(() => contentItems.id, { onDelete: "cascade" }),
    scheduledFor: date("scheduled_for"),
    taughtAt: timestamp("taught_at", { withTimezone: true }),
    updatedByTeacherId: uuid("updated_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.classId, t.contentId] })],
);

/**
 * The school's shared cart. Anyone at the school adds lines (from a lesson's Prep tab, from Curie, from the kit
 * page); an admin submits the whole cart as one school order. Lines are never deleted: removing one marks it removed.
 */
export const schoolCartLines = pgTable(
  "school_cart_lines",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    skuId: uuid("sku_id").notNull().references(() => skus.id),
    quantity: integer("quantity").notNull(),
    note: text("note"),
    addedByTeacherId: uuid("added_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    source: text("source").notNull().default("orders"), // orders | lesson | curie | kit
    status: text("status").notNull().default("open"), // open | submitted | removed
    schoolOrderId: uuid("school_order_id"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("school_cart_org_idx").on(t.orgId, t.status)],
);

/** One submitted school cart. It becomes one quote per product (quotes hold one product each), all under this order. */
export const schoolOrders = pgTable(
  "school_orders",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    submittedByTeacherId: uuid("submitted_by_teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    payment: text("payment").notNull(), // po | card
    quoteIds: uuid("quote_ids").array().notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("school_orders_org_idx").on(t.orgId)],
);

/** "My teaching": what a teacher tells Curie about their own teaching. Private to the teacher; editable and deletable. */
export const teacherContext = pgTable("teacher_context", {
  teacherId: uuid("teacher_id").primaryKey().references(() => teachers.id, { onDelete: "cascade" }),
  grade: text("grade"),
  periodMinutes: integer("period_minutes"),
  classCount: integer("class_count"),
  classSize: integer("class_size"),
  curriculumName: text("curriculum_name"),
  curriculum: text("curriculum"),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A teacher's conversation with Curie. Deleted after 30 days unless saved. */
export const curieTeacherThreads = pgTable(
  "curie_teacher_threads",
  {
    id: id(),
    teacherId: uuid("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    saved: boolean("saved").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("curie_teacher_threads_teacher_idx").on(t.teacherId)],
);

/** One turn: the teacher's message, or Curie's answer with its tool calls and action cards. Token cost per message. */
export const curieTeacherMessages = pgTable(
  "curie_teacher_messages",
  {
    id: id(),
    threadId: uuid("thread_id").notNull().references(() => curieTeacherThreads.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // teacher | curie
    text: text("text").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("curie_teacher_messages_thread_idx").on(t.threadId), index("curie_teacher_messages_teacher_idx").on(t.teacherId, t.createdAt)],
);

/** What Curie made that the teacher kept: an adapted plan or a handout. Kept until the teacher deletes it. */
export const curieTeacherOutputs = pgTable(
  "curie_teacher_outputs",
  {
    id: id(),
    teacherId: uuid("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
    contentId: uuid("content_id").references(() => contentItems.id, { onDelete: "set null" }),
    kind: text("kind").notNull(), // plan | handout
    title: text("title").notNull(),
    body: jsonb("body").$type<Block[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("curie_teacher_outputs_teacher_idx").on(t.teacherId)],
);

// =====================================================================================
// Curie.AI gateway (docs/curie-ai/plan.pdf). Three AI roles behind one server-side gateway: the Teacher Integrator
// (Gemini), the Student Tutor (NVIDIA) and the home screen question generator (NVIDIA). All NEW tables (DECISIONS D9).
// No table here holds a student's name, email or school: the Tutor's transcripts go to the existing curie_messages
// table (its retention purge and teacher transcript view already cover them), and metering stores only an opaque
// actor key (an HMAC for anyone who is not an adult account).
// =====================================================================================

/**
 * The kit catalog the Integrator matches against. Staff edit it in Studio; the model only ever reads it through the
 * search_kits / get_kit tools, and the server rejects any kit_id that isn't a row here.
 */
export const curieKitCatalog = pgTable(
  "curie_kit_catalog",
  {
    kitId: text("kit_id").primaryKey(), // CHEM-014: the only thing the model may cite
    kitRef: uuid("kit_ref").references(() => kits.id, { onDelete: "set null" }), // the platform kit, for "you own this"
    name: text("name").notNull(),
    summary: text("summary").notNull().default(""),
    subject: text("subject").notNull(), // Chemistry
    course: text("course").notNull().default(""), // HS Chemistry
    ngssPe: text("ngss_pe").array().notNull().default(sql`'{}'::text[]`), // HS-PS1-5
    topics: text("topics").array().notNull().default(sql`'{}'::text[]`),
    keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
    classPeriods: integer("class_periods").notNull().default(1),
    groupSize: integer("group_size"),
    unitsPerKit: integer("units_per_kit"),
    prerequisites: text("prerequisites").array().notNull().default(sql`'{}'::text[]`), // other kit_ids
    safetyLevel: text("safety_level").notNull().default(""),
    safetyNotes: text("safety_notes").notNull().default(""),
    onlineLabUrl: text("online_lab_url"),
    teacherGuideUrl: text("teacher_guide_url"),
    leadTimeDays: integer("lead_time_days").notNull().default(10),
    status: text("status").notNull().default("active"), // active | retired (retired kits are never recommended)
    updatedBy: text("updated_by"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("curie_kit_catalog_subject_idx").on(t.subject, t.status)],
);

/** Kill switch per role (lookup | planner | tutor | questions), set from Studio. No row = on. */
export const curieAiSwitches = pgTable("curie_ai_switches", {
  role: text("role").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  reason: text("reason"),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A school or district turning every AI feature off for its schools. No row = on. A district's row covers its schools. */
export const curieAiOrgSettings = pgTable("curie_ai_org_settings", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  aiEnabled: boolean("ai_enabled").notNull().default(true),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Metering: one row per model call (live or local stand-in). Cost per role, per school and per account type, and the
 * source for quotas. actor_key is "t:<teacherId>" for adult accounts, "s:<staffId>" for staff and an HMAC for
 * anyone else; never a name or email. No prompt or reply text is stored here.
 */
export const curieAiCalls = pgTable(
  "curie_ai_calls",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    role: text("role").notNull(), // lookup | planner | tutor | questions
    provider: text("provider").notNull(), // gemini | nvidia | local
    model: text("model").notNull(),
    keyName: text("key_name").notNull(), // CURIE_KEY_LOOKUP ...
    accountType: text("account_type").notNull(),
    actorKey: text("actor_key").notNull(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "set null" }),
    mode: text("mode").notNull(), // live | local
    ok: boolean("ok").notNull().default(true),
    error: text("error"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("curie_ai_calls_actor_idx").on(t.role, t.actorKey, t.createdAt), index("curie_ai_calls_org_idx").on(t.orgId, t.createdAt)],
);

/**
 * The Tutor's per-class settings beside the existing classes row (on/off stays classes.curie_enabled, off by default).
 * help_level: hints | concepts | check_work. assessment_lock: the Tutor is closed while a quiz or test is open.
 */
export const curieClassTutor = pgTable("curie_class_tutor", {
  classId: uuid("class_id").primaryKey().references(() => classes.id, { onDelete: "cascade" }),
  helpLevel: text("help_level").notNull().default("hints"),
  assessmentLock: boolean("assessment_lock").notNull().default(false),
  assessmentLockUntil: timestamp("assessment_lock_until", { withTimezone: true }),
  dailyLimitEach: integer("daily_limit_each").notNull().default(30), // messages per learner per day
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Background work (year-plan extraction and matching, question batches). Picked up by after() and by the cron sweep. */
export const curieJobs = pgTable(
  "curie_jobs",
  {
    id: id(),
    kind: text("kind").notNull(), // yearplan_extract | yearplan_match | questions_batch
    refId: text("ref_id").notNull(),
    status: text("status").notNull().default("queued"), // queued | running | done | failed
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("curie_jobs_status_idx").on(t.status, t.runAfter)],
);

/** A teacher's year plan. The source text is sealed (DECISIONS D8) and scanned for pupil names before any model call. */
export const curieYearPlans = pgTable(
  "curie_year_plans",
  {
    id: id(),
    teacherId: uuid("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    classId: uuid("class_id").references(() => classes.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    sourceKind: text("source_kind").notNull(), // paste | docx | pdf | gdoc
    sourceSealed: text("source_sealed").notNull(),
    // { startDate, endDate, holidays: [{ start, end }], testingWeeks: [weekStart] }
    calendar: jsonb("calendar").$type<Record<string, unknown>>().notNull().default({}),
    kitsPerWeek: integer("kits_per_week").notNull().default(1),
    allowRepeats: boolean("allow_repeats").notNull().default(false),
    status: text("status").notNull().default("extracting"), // extracting | extracted | matching | ready | failed
    error: text("error"),
    readySeenAt: timestamp("ready_seen_at", { withTimezone: true }), // "your schedule is ready" notice shown
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("curie_year_plans_teacher_idx").on(t.teacherId), index("curie_year_plans_org_idx").on(t.orgId)],
);

/** One week of a year plan: what the teacher teaches (extracted, then checked by the teacher) and the matched kit. */
export const curieYearPlanWeeks = pgTable(
  "curie_year_plan_weeks",
  {
    id: id(),
    planId: uuid("plan_id").notNull().references(() => curieYearPlans.id, { onDelete: "cascade" }),
    weekStart: date("week_start").notNull(),
    slot: integer("slot").notNull().default(0), // 0 = the week's first kit; more when kits_per_week > 1
    unit: text("unit").notNull().default(""),
    topics: text("topics").array().notNull().default(sql`'{}'::text[]`),
    ngssPe: text("ngss_pe").array().notNull().default(sql`'{}'::text[]`),
    teachingDays: integer("teaching_days").notNull().default(5),
    kitId: text("kit_id"), // null = no kit fits this week; always checked against curie_kit_catalog
    fitReason: text("fit_reason"),
    periodsNeeded: integer("periods_needed"),
    owned: boolean("owned"),
    orderBy: date("order_by"),
    confidence: text("confidence"), // high | medium | low
    state: text("state").notNull().default("proposed"), // proposed | accepted | cleared | flagged
    flag: text("flag"), // why the server dropped the model's pick
    locked: boolean("locked").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("curie_year_plan_weeks_plan_week_idx").on(t.planId, t.weekStart, t.slot)],
);

/** One nightly batch of home screen questions for a unit (course + standard) and audience. */
export const curieQuestionBatches = pgTable(
  "curie_question_batches",
  {
    id: id(),
    unitKey: text("unit_key").notNull(), // "<course>|<ngss_pe>"
    audience: text("audience").notNull(), // student | teacher | admin
    status: text("status").notNull().default("queued"), // queued | running | done | failed
    requested: integer("requested").notNull().default(0),
    kept: integer("kept").notNull().default(0),
    dropped: integer("dropped").notNull().default(0),
    model: text("model"),
    reviewState: text("review_state").notNull().default("pending"), // pending | approved | rejected
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("curie_question_batches_unit_idx").on(t.unitKey, t.audience)],
);

/** The question cache the home screen reads. Never filled by a live call on page load. */
export const curieQuestions = pgTable(
  "curie_questions",
  {
    id: id(),
    batchId: uuid("batch_id").references(() => curieQuestionBatches.id, { onDelete: "cascade" }),
    unitKey: text("unit_key").notNull(),
    course: text("course").notNull().default(""),
    ngssPe: text("ngss_pe").notNull().default(""),
    audience: text("audience").notNull(),
    qtype: text("qtype").notNull(), // multiple_choice | short_answer | discussion
    question: text("question").notNull(),
    choices: jsonb("choices").$type<string[]>(),
    answerKey: text("answer_key").notNull().default(""),
    explanation: text("explanation").notNull().default(""),
    kitId: text("kit_id"),
    checkStatus: text("check_status").notNull().default("passed"), // passed | failed
    reviewState: text("review_state").notNull().default("pending"), // pending | approved | rejected
    createdAt: createdAt(),
  },
  (t) => [index("curie_questions_unit_idx").on(t.unitKey, t.audience, t.reviewState)],
);

// =====================================================================================
// Lab Playground (docs/lab-playground.md): who may design labs, their labs, versions, submissions, reviews, and what is
// live. All NEW tables (DECISIONS D9). The lab itself is one JSON document (src/lib/lab-studio/spec.ts). No table here
// holds anything about a pupil: their results go to the existing lab_runs and progress tables, like every other lab.
// =====================================================================================

/** The permission to design labs, and certification. No row = no permission. Every change is also in audit_log. */
export const labDesigners = pgTable("lab_designers", {
  teacherId: uuid("teacher_id")
    .primaryKey()
    .references(() => teachers.id, { onDelete: "cascade" }),
  canDesign: boolean("can_design").notNull().default(false),
  canDesignById: uuid("can_design_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
  canDesignAt: timestamp("can_design_at", { withTimezone: true }),
  canDesignNote: text("can_design_note").notNull().default(""),
  certification: text("certification").notNull().default("none"), // none | certified | revoked
  certificationById: uuid("certification_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
  certificationAt: timestamp("certification_at", { withTimezone: true }),
  certificationNote: text("certification_note").notNull().default(""),
  createdAt: createdAt(),
});

/** A designer's lab. `rev` goes up by one on every save, so two people can't silently overwrite each other. */
export const labProjects = pgTable(
  "lab_projects",
  {
    id: id(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    draft: jsonb("draft").$type<LabSpec>().notNull(),
    rev: integer("rev").notNull().default(1),
    copiedFrom: text("copied_from"), // "template:<id>" or "lab:<project id>"
    updatedById: uuid("updated_by_id").references(() => teachers.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("lab_projects_owner_idx").on(t.ownerId, t.updatedAt)],
);

/** Numbered snapshots. Rows are written once and never changed. */
export const labProjectVersions = pgTable(
  "lab_project_versions",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => labProjects.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    spec: jsonb("spec").$type<LabSpec>().notNull(),
    note: text("note").notNull().default(""),
    authorId: uuid("author_id").references(() => teachers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("lab_project_versions_number_idx").on(t.projectId, t.number)],
);

/** Other designers a lab is shared with. */
export const labCollaborators = pgTable(
  "lab_collaborators",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => labProjects.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // editor | commenter | viewer
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.teacherId] }), index("lab_collaborators_teacher_idx").on(t.teacherId)],
);

/** Comments designers leave on a lab, optionally on one thing in it (anchor, e.g. "object:beaker1"). */
export const labComments = pgTable(
  "lab_comments",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => labProjects.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => teachers.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    anchor: text("anchor"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("lab_comments_project_idx").on(t.projectId, t.createdAt)],
);

/** A frozen version sent to Curiocrate: to get certified, or to be published. "submitted" is the only open state. */
export const labSubmissions = pgTable(
  "lab_submissions",
  {
    id: id(),
    kind: text("kind").notNull(), // certification | publish
    projectId: uuid("project_id")
      .notNull()
      .references(() => labProjects.id, { onDelete: "cascade" }),
    versionId: uuid("version_id")
      .notNull()
      .references(() => labProjectVersions.id, { onDelete: "cascade" }),
    submittedById: uuid("submitted_by_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("submitted"), // submitted | changes_requested | approved | rejected | withdrawn
    report: jsonb("report").$type<Issue[]>().notNull().default([]), // what the checks said when it was submitted
    decidedById: uuid("decided_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    index("lab_submissions_status_idx").on(t.status, t.createdAt),
    index("lab_submissions_project_idx").on(t.projectId),
    uniqueIndex("lab_submissions_one_certification_idx").on(t.submittedById).where(sql`kind = 'certification' and status = 'submitted'`),
    uniqueIndex("lab_submissions_one_publish_idx").on(t.projectId).where(sql`kind = 'publish' and status = 'submitted'`),
  ],
);

/** One Studio reviewer's scores (1-5) and written feedback on a submission. */
export const labReviews = pgTable(
  "lab_reviews",
  {
    id: id(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => labSubmissions.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id").references(() => adminUsers.id, { onDelete: "set null" }),
    accuracy: integer("accuracy").notNull(),
    safety: integer("safety").notNull(),
    learning: integer("learning").notNull(),
    usability: integer("usability").notNull(),
    feedback: jsonb("feedback").$type<{ accuracy: string; safety: string; learning: string; usability: string; overall: string }>().notNull(),
    recommendation: text("recommendation").notNull(), // approve | changes | reject
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("lab_reviews_reviewer_idx").on(t.submissionId, t.reviewerId)],
);

/**
 * What students open at /labs/<slug>. It holds its own copy of the approved version, so a class keeps its lab even if
 * the designer edits, archives or deletes theirs. Unpublishing sets live = false and keeps everything else.
 */
export const labPublications = pgTable(
  "lab_publications",
  {
    id: id(),
    slug: text("slug").notNull(),
    projectId: uuid("project_id").references(() => labProjects.id, { onDelete: "set null" }),
    designerId: uuid("designer_id").references(() => teachers.id, { onDelete: "set null" }),
    submissionId: uuid("submission_id").references(() => labSubmissions.id, { onDelete: "set null" }),
    contentId: uuid("content_id").references(() => contentItems.id, { onDelete: "set null" }),
    version: integer("version").notNull(),
    spec: jsonb("spec").$type<LabSpec>().notNull(),
    live: boolean("live").notNull().default(true),
    approvedById: uuid("approved_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
    unpublishedById: uuid("unpublished_by_id").references(() => adminUsers.id, { onDelete: "set null" }),
    unpublishedAt: timestamp("unpublished_at", { withTimezone: true }),
    unpublishedNote: text("unpublished_note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("lab_publications_slug_idx").on(t.slug), uniqueIndex("lab_publications_project_idx").on(t.projectId), index("lab_publications_content_idx").on(t.contentId)],
);
