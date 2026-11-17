import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { adminUsers, assets, kitApprovals, kitParts, kits, kitStageHistory, kitVersions, recordLinks, tasks, type BomLine } from "@/db/schema";
import { asRole, can, tierOf } from "./auth/roles";
import { partsTotal } from "./kit-parts";
import { asStage, canApproveGate, canMoveKit, isFinalGate, nextStage, SPEC_SECTIONS, STAGE_LABEL, stageIndex, STAGES, type Stage } from "./pipeline-shared";
import { studioAudit, type StudioActor } from "./studio-audit";
import { notify } from "./team/notify";

// Kit development (Phase 3): the pipeline board, gates and approvals, stage owners and due dates, the kit's spec,
// version history with frozen bills of materials, its online version, and linked Drive files and assets.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const UUID = /^[0-9a-f-]{36}$/i;
const fail = (error: string) => ({ ok: false as const, error });

async function kitOr(id: string) {
  if (!UUID.test(id)) return null;
  const d = await db();
  const [k] = await d.select().from(kits).where(eq(kits.id, id));
  return k ?? null;
}

async function activeApprovals(kitId: string) {
  const d = await db();
  return d.select().from(kitApprovals).where(and(eq(kitApprovals.kitId, kitId), isNull(kitApprovals.revokedAt)));
}

async function approverIds(stage: Stage) {
  const d = await db();
  const team = await d.select({ id: adminUsers.id, role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.active, true));
  return team.filter((u) => canApproveGate(asRole(u.role), stage)).map((u) => u.id);
}

/** Every kit once, by stage, with its current stage's owner, due date, gate approval and open to-dos. */
export async function pipelineBoard() {
  const d = await db();
  const [allKits, approvals, people, open] = await Promise.all([
    d.select().from(kits).orderBy(asc(kits.sortOrder), asc(kits.createdAt)),
    d.select().from(kitApprovals).where(isNull(kitApprovals.revokedAt)),
    d.select({ id: adminUsers.id, name: adminUsers.name, avatarKey: adminUsers.avatarKey }).from(adminUsers),
    d.select({ kitId: tasks.kitId }).from(tasks).where(eq(tasks.status, "open")),
  ]);
  const who = new Map(people.map((p) => [p.id, p]));
  const cards = allKits.map((k) => {
    const stage = asStage(k.stage);
    const ownerId = k.stageOwners?.[stage];
    return {
      kit: k,
      stage,
      owner: ownerId ? (who.get(ownerId) ?? null) : null,
      due: k.stageDue?.[stage] ?? null,
      approved: approvals.some((a) => a.kitId === k.id && a.stage === stage),
      openTasks: open.filter((t) => t.kitId === k.id).length,
    };
  });
  return STAGES.map((s) => ({ stage: s, label: STAGE_LABEL[s], cards: cards.filter((c) => c.stage === s) }));
}

/** Approves the gate at the end of the kit's current stage. The final gate (into Launched) is Admin only. */
export async function approveGate(actor: StudioActor, kitId: string, note = ""): Promise<Result> {
  const k = await kitOr(kitId);
  if (!k) return fail("That kit no longer exists.");
  const stage = asStage(k.stage);
  if (!nextStage(stage)) return fail("A launched kit has no gate left to approve.");
  if (!canApproveGate(actor.role, stage)) return fail(isFinalGate(stage) ? "Only an Admin can approve the final gate (into Launched)." : "Only heads and admins approve gates.");
  if ((await activeApprovals(kitId)).some((a) => a.stage === stage)) return { ok: true };
  const d = await db();
  await d.insert(kitApprovals).values({ kitId, stage, approverId: actor.adminId, note: note.trim().slice(0, 500) });
  await studioAudit(actor, "kit.gate_approve", "kit", kitId, { stage, final: isFinalGate(stage) });
  const ownerId = k.stageOwners?.[stage];
  await notify([ownerId].filter((x) => x !== actor.adminId), { kind: "approval", title: `Gate approved: ${k.name}`, body: `${STAGE_LABEL[stage]} → ${STAGE_LABEL[nextStage(stage)!]} can go ahead.`, link: `/admin/kits/${kitId}` });
  return { ok: true };
}

/** Withdraws an approval of the current gate (the approver or an Admin). */
export async function withdrawApproval(actor: StudioActor, kitId: string): Promise<Result> {
  const k = await kitOr(kitId);
  if (!k) return fail("That kit no longer exists.");
  const stage = asStage(k.stage);
  const mine = (await activeApprovals(kitId)).filter((a) => a.stage === stage && (a.approverId === actor.adminId || actor.role === "admin"));
  if (!mine.length) return fail("There is no approval of yours to withdraw.");
  const d = await db();
  await d.update(kitApprovals).set({ revokedAt: new Date() }).where(inArray(kitApprovals.id, mine.map((a) => a.id)));
  await studioAudit(actor, "kit.gate_withdraw", "kit", kitId, { stage });
  return { ok: true };
}

/** Asks the people who can approve the current gate to look at it. */
export async function requestApproval(actor: StudioActor, kitId: string): Promise<Result<{ sent: number }>> {
  const k = await kitOr(kitId);
  if (!k) return fail("That kit no longer exists.");
  const stage = asStage(k.stage);
  if (!nextStage(stage)) return fail("A launched kit has no gate left.");
  const ids = (await approverIds(stage)).filter((i) => i !== actor.adminId);
  await notify(ids, { kind: "approval", title: `Approval requested: ${k.name}`, body: `Gate ${STAGE_LABEL[stage]} → ${STAGE_LABEL[nextStage(stage)!]}${isFinalGate(stage) ? " (final gate, Admin only)" : ""}.`, link: `/admin/kits/${kitId}` });
  await studioAudit(actor, "kit.gate_request", "kit", kitId, { stage });
  return { ok: true, sent: ids.length };
}

/**
 * Moves a kit. Forward: only to the next stage, and only once the gate at the end of the current stage is approved.
 * Back: to any earlier stage; approvals of the stages it re-enters are voided so their gates are approved again.
 */
export async function moveKit(actor: StudioActor, kitId: string, to: Stage, note = ""): Promise<Result> {
  const k = await kitOr(kitId);
  if (!k) return fail("That kit no longer exists.");
  const from = asStage(k.stage);
  if (!canMoveKit(actor.role, k.stageOwners?.[from] === actor.adminId)) return fail("Only Production, Admins or this stage's owner move the kit.");
  if (to === from) return { ok: true };
  const d = await db();
  if (stageIndex(to) > stageIndex(from)) {
    if (to !== nextStage(from)) return fail("Kits move forward one stage at a time.");
    if (!(await activeApprovals(kitId)).some((a) => a.stage === from)) return fail(`The ${STAGE_LABEL[from]} gate needs an approval first${isFinalGate(from) ? " from an Admin" : " from a head or an admin"}.`);
  } else {
    const reentered = STAGES.slice(stageIndex(to));
    await d.update(kitApprovals).set({ revokedAt: new Date() }).where(and(eq(kitApprovals.kitId, kitId), inArray(kitApprovals.stage, [...reentered]), isNull(kitApprovals.revokedAt)));
  }
  await d.update(kits).set({ stage: to }).where(eq(kits.id, kitId));
  await d.insert(kitStageHistory).values({ kitId, fromStage: from, toStage: to, byId: actor.adminId, note: note.trim().slice(0, 500) });
  await studioAudit(actor, "kit.stage", "kit", kitId, { from, to });
  const owner = k.stageOwners?.[to];
  await notify([owner].filter((x) => x !== actor.adminId), { kind: "approval", title: `${k.name} is in ${STAGE_LABEL[to]}`, body: "You own this stage.", link: `/admin/kits/${kitId}` });
  return { ok: true };
}

const canEditKit = (actor: StudioActor) => can(actor.role, "kits");

export async function setStagePlan(actor: StudioActor, kitId: string, stage: Stage, ownerId: string | null, due: string | null): Promise<Result> {
  if (!canEditKit(actor)) return fail("Only Production and Admins plan stages.");
  const k = await kitOr(kitId);
  if (!k) return fail("That kit no longer exists.");
  const d = await db();
  if (ownerId) {
    const [u] = await d.select().from(adminUsers).where(eq(adminUsers.id, ownerId));
    if (!u || !u.active || asRole(u.role) === "viewer") return fail("Choose an active Studio member (not a Viewer) as owner.");
  }
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return fail("Pick a due date.");
  const owners = { ...k.stageOwners };
  const dues = { ...k.stageDue };
  if (ownerId) owners[stage] = ownerId;
  else delete owners[stage];
  if (due) dues[stage] = due;
  else delete dues[stage];
  await d.update(kits).set({ stageOwners: owners, stageDue: dues }).where(eq(kits.id, kitId));
  await studioAudit(actor, "kit.stage_plan", "kit", kitId, { stage, ownerId, due });
  if (ownerId && ownerId !== actor.adminId && ownerId !== k.stageOwners?.[stage]) {
    await notify([ownerId], { kind: "approval", title: `You own ${STAGE_LABEL[stage]} for ${k.name}`, body: due ? `Due ${due}.` : "", link: `/admin/kits/${kitId}` });
  }
  return { ok: true };
}

export async function saveSpec(actor: StudioActor, kitId: string, spec: Record<string, string>): Promise<Result> {
  if (!canEditKit(actor)) return fail("Only Production and Admins edit the spec.");
  if (!(await kitOr(kitId))) return fail("That kit no longer exists.");
  const clean = Object.fromEntries(SPEC_SECTIONS.map(([k]) => [k, String(spec[k] ?? "").slice(0, 8000)]).filter(([, v]) => v.trim()));
  const d = await db();
  await d.update(kits).set({ spec: clean }).where(eq(kits.id, kitId));
  await studioAudit(actor, "kit.spec", "kit", kitId, { sections: Object.keys(clean) });
  return { ok: true };
}

/**
 * Cuts a new version: the current bill of materials is frozen into it with its rolled-up cost (unpriced parts make the
 * cost a minimum). Versions are never edited afterwards. The new version becomes current.
 */
export async function cutVersion(actor: StudioActor, kitId: string, version: string, notes: string): Promise<Result<{ id: string }>> {
  if (!canEditKit(actor)) return fail("Only Production and Admins cut versions.");
  const v = version.trim().slice(0, 20);
  if (!/^[\w.-]+$/.test(v)) return fail("Name the version with letters, digits, dots or dashes (e.g. 1.1).");
  if (!(await kitOr(kitId))) return fail("That kit no longer exists.");
  const d = await db();
  if ((await d.select({ id: kitVersions.id }).from(kitVersions).where(and(eq(kitVersions.kitId, kitId), eq(kitVersions.version, v)))).length) return fail(`Version ${v} already exists.`);
  const parts = await d.select().from(kitParts).where(eq(kitParts.kitId, kitId)).orderBy(asc(kitParts.sortOrder));
  const bom: BomLine[] = parts.map((p) => ({ name: p.name, quantity: p.quantity, unitCostCents: p.unitCostCents, supplier: p.supplier, supplierUrl: p.supplierUrl, notes: p.notes }));
  const total = partsTotal(bom);
  const row = await d.transaction(async (tx) => {
    await tx.update(kitVersions).set({ isCurrent: false }).where(eq(kitVersions.kitId, kitId));
    const [r] = await tx.insert(kitVersions).values({ kitId, version: v, notes: notes.trim().slice(0, 2000) || null, isCurrent: true, bom, costCents: total.cents, unpriced: total.unpriced, createdById: actor.adminId }).returning();
    return r;
  });
  await studioAudit(actor, "kit.version", "kit", kitId, { version: v, parts: bom.length, costCents: total.cents });
  return { ok: true, id: row.id };
}

/** Links a physical kit to its online version on the teacher platform (an online kit), or unlinks it. */
export async function setOnlineKit(actor: StudioActor, kitId: string, onlineKitId: string | null): Promise<Result> {
  if (!canEditKit(actor)) return fail("Only Production and Admins link kits.");
  const k = await kitOr(kitId);
  if (!k) return fail("That kit no longer exists.");
  if (k.kind !== "physical") return fail("Only a physical kit links to an online version.");
  if (onlineKitId) {
    const o = await kitOr(onlineKitId);
    if (!o || o.kind !== "online") return fail("Choose an online kit.");
  }
  const d = await db();
  await d.update(kits).set({ onlineKitId }).where(eq(kits.id, kitId));
  await studioAudit(actor, "kit.online_link", "kit", kitId, { onlineKitId });
  return { ok: true };
}

export type LinkTarget = "kit" | "lesson";

/** Adds a Google Drive (or other https) link, or a library asset, to a kit or lesson. */
export async function addLink(actor: StudioActor, targetType: LinkTarget, targetId: string, input: { title?: string; url?: string; assetId?: string }): Promise<Result> {
  if (actor.role === "viewer") return fail("Viewers can't change records.");
  if (!UUID.test(targetId)) return fail("Not found.");
  const d = await db();
  if (input.assetId) {
    if (!UUID.test(input.assetId)) return fail("Choose an asset.");
    const [a] = await d.select().from(assets).where(eq(assets.id, input.assetId));
    if (!a) return fail("That asset no longer exists.");
    const dup = await d.select({ id: recordLinks.id }).from(recordLinks).where(and(eq(recordLinks.targetType, targetType), eq(recordLinks.targetId, targetId), eq(recordLinks.assetId, a.id)));
    if (!dup.length) await d.insert(recordLinks).values({ targetType, targetId, kind: "asset", title: a.name, assetId: a.id, createdById: actor.adminId });
    await studioAudit(actor, "link.asset", targetType, targetId, { assetId: a.id });
    return { ok: true };
  }
  let url: URL;
  try {
    url = new URL(String(input.url ?? "").trim());
  } catch {
    return fail("Paste a full link (https://…).");
  }
  if (url.protocol !== "https:") return fail("Links must start with https://.");
  const drive = /(^|\.)(drive|docs)\.google\.com$/.test(url.hostname);
  const title = (input.title ?? "").trim().slice(0, 160) || (drive ? "Google Drive file" : url.hostname);
  await d.insert(recordLinks).values({ targetType, targetId, kind: drive ? "drive" : "link", title, url: url.toString(), createdById: actor.adminId });
  await studioAudit(actor, "link.add", targetType, targetId, { url: url.toString() });
  return { ok: true };
}

export async function removeLink(actor: StudioActor, id: string): Promise<Result<{ targetType: string; targetId: string }>> {
  if (actor.role === "viewer") return fail("Viewers can't change records.");
  if (!UUID.test(id)) return fail("Not found.");
  const d = await db();
  const [l] = await d.select().from(recordLinks).where(eq(recordLinks.id, id));
  if (!l) return fail("That link no longer exists.");
  await d.delete(recordLinks).where(eq(recordLinks.id, id));
  await studioAudit(actor, "link.remove", l.targetType, l.targetId, { title: l.title });
  return { ok: true, targetType: l.targetType, targetId: l.targetId };
}

export async function linksOf(targetType: LinkTarget, targetId: string) {
  if (!UUID.test(targetId)) return [];
  const d = await db();
  return d
    .select({ l: recordLinks, asset: assets })
    .from(recordLinks)
    .leftJoin(assets, eq(assets.id, recordLinks.assetId))
    .where(and(eq(recordLinks.targetType, targetType), eq(recordLinks.targetId, targetId)))
    .orderBy(asc(recordLinks.createdAt));
}

/** Everything on a kit's record page beyond its content: history, approvals, versions, links, to-dos. */
export async function kitRecord(kitId: string) {
  const k = await kitOr(kitId);
  if (!k) return null;
  const d = await db();
  const [history, approvals, versions, links, people, kitTasks, onlineKits, physicalUsingMe] = await Promise.all([
    d.select().from(kitStageHistory).where(eq(kitStageHistory.kitId, kitId)).orderBy(desc(kitStageHistory.createdAt)).limit(50),
    d.select().from(kitApprovals).where(eq(kitApprovals.kitId, kitId)).orderBy(desc(kitApprovals.createdAt)),
    d.select().from(kitVersions).where(eq(kitVersions.kitId, kitId)).orderBy(desc(kitVersions.releasedAt)),
    linksOf("kit", kitId),
    d.select({ id: adminUsers.id, name: adminUsers.name, role: adminUsers.role, active: adminUsers.active, avatarKey: adminUsers.avatarKey }).from(adminUsers).orderBy(adminUsers.name),
    d.select().from(tasks).where(eq(tasks.kitId, kitId)).orderBy(asc(tasks.dueAt)),
    d.select({ id: kits.id, name: kits.name, slug: kits.slug, status: kits.status }).from(kits).where(eq(kits.kind, "online")).orderBy(kits.name),
    d.select({ id: kits.id, name: kits.name }).from(kits).where(eq(kits.onlineKitId, kitId)),
  ]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const stage = asStage(k.stage);
  const named = approvals.map((a) => ({ ...a, approverName: a.approverId ? (name.get(a.approverId) ?? "Former member") : "Former member" }));
  return {
    kit: k,
    stage,
    history: history.map((h) => ({ ...h, byName: h.byId ? (name.get(h.byId) ?? "Former member") : "System" })),
    approvals: named,
    currentApproval: named.find((a) => a.stage === stage && !a.revokedAt) ?? null,
    versions: versions.map((v) => ({ ...v, byName: v.createdById ? (name.get(v.createdById) ?? "Former member") : null })),
    links,
    people: people.filter((p) => p.active && asRole(p.role) !== "viewer").map((p) => ({ ...p, role: asRole(p.role) })),
    peopleName: name,
    tasks: kitTasks,
    onlineKits,
    onlineKit: k.onlineKitId ? (onlineKits.find((o) => o.id === k.onlineKitId) ?? null) : null,
    physicalUsingMe,
  };
}

/** Kits whose current gate this person can approve and nobody has approved yet (dashboard). */
export async function gatesAwaiting(actor: StudioActor) {
  const t = tierOf(actor.role);
  if (t !== "admin" && t !== "staff") return [];
  const d = await db();
  const [allKits, approvals] = await Promise.all([d.select().from(kits), d.select().from(kitApprovals).where(isNull(kitApprovals.revokedAt))]);
  return allKits
    .map((k) => ({ kit: k, stage: asStage(k.stage) }))
    .filter(({ kit, stage }) => canApproveGate(actor.role, stage) && !approvals.some((a) => a.kitId === kit.id && a.stage === stage));
}

/** Stage due dates from today on (calendar and dashboard). */
export async function stageDeadlines(from: Date, to: Date) {
  const d = await db();
  const all = await d.select({ id: kits.id, name: kits.name, stage: kits.stage, stageDue: kits.stageDue }).from(kits);
  const out: { kitId: string; kitName: string; stage: Stage; due: string; current: boolean }[] = [];
  const lo = from.toISOString().slice(0, 10);
  const hi = to.toISOString().slice(0, 10);
  for (const k of all) for (const [s, due] of Object.entries(k.stageDue ?? {})) if (due >= lo && due <= hi) out.push({ kitId: k.id, kitName: k.name, stage: asStage(s), due, current: asStage(k.stage) === s });
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

