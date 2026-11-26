import "server-only";
import { newSecret, openSecret, otpauthUri, sealSecret, verifyCode } from "./totp";
import { and, count, eq, gt, ne, or } from "drizzle-orm";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/db";
import { adminMfa, adminSessions, adminUsers, auditLog } from "@/db/schema";
import { randomToken, sha256, signToken, verifyToken } from "../crypto";
import { joinDefaultChannels } from "../team/channels";
import { adminIds, notify, notifyAdminsOfRisk } from "../team/notify";
import { asRole, ROLE_LABEL, STUDIO_ROLES, type StudioRole } from "./roles";

// Company (Curiocrate Studio) accounts. Studio is reachable ONLY with a Studio username + password: teacher
// Google sign-in never grants Studio access. Accounts live in the database (admin_users), so the team can add
// people later from Studio → Team. Sessions are database rows behind a signed cookie, so signing out, disabling
// an account or changing a password ends its sessions everywhere.

const scrypt = promisify(scryptCb) as (pw: string, salt: string, len: number) => Promise<Buffer>;

export const ADMIN_COOKIE = "cc_admin";
export const ADMIN_COOKIE_AUDIENCE = "company-admin";
const TTL = 12 * 3600;
export const MIN_PASSWORD = 12;
const MAX_FAILS = 8;
const LOCK_MINUTES = 15;

// Initial account for local development and the automated tests only (its password is in the e2e suite).
// A deployed site (any VERCEL_ENV) never uses it: the first account comes from ADMIN_USERNAME + ADMIN_PASSWORD.
const DEV_USERNAME = "CurioCrateAdmin";
const DEV_HASH =
  "scrypt:b0903c529ac89dc31a9df2223fc7cfb3:f2689dc6bcb985b2b33bb658e6267a4813df78897af30ef8b7286916051972856e59ec5ad8d9370bbd851a7c5ef067a47de3ef1b61dde488596f3b19971a7ae0";
const DUMMY_HASH = DEV_HASH; // compared against when a username does not exist, so timing doesn't reveal it

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const got = await scrypt(password, salt, 64);
  const want = Buffer.from(hash, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

export function passwordProblem(password: string, username?: string) {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (username && password.toLowerCase().includes(username.toLowerCase())) return "The password can't contain the username.";
  if (new Set(password).size < 6) return "Use a less repetitive password.";
  return null;
}

const onDeployedSite = () => !!process.env.VERCEL_ENV;

/**
 * Creates the first Studio account when there is none. On a deployed site that needs ADMIN_USERNAME and
 * ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) in the environment. ADMIN_PASSWORD_RESET=1 resets that account's
 * password to the environment value (account recovery; remove the variable afterwards).
 */
export async function ensureBootstrapAdmin() {
  const d = await db();
  const username = process.env.ADMIN_USERNAME?.trim() || DEV_USERNAME;
  const envHash = process.env.ADMIN_PASSWORD_HASH?.trim() || (process.env.ADMIN_PASSWORD ? await hashPassword(process.env.ADMIN_PASSWORD) : null);
  const [{ n }] = await d.select({ n: count() }).from(adminUsers);
  if (n === 0) {
    const hash = envHash ?? (onDeployedSite() ? null : DEV_HASH);
    if (!hash) return { ready: false as const };
    const [made] = await d.insert(adminUsers).values({ username, name: username, role: "admin", passwordHash: hash }).onConflictDoNothing().returning({ id: adminUsers.id });
    if (made) await joinDefaultChannels(made.id);
    return { ready: true as const };
  }
  if (process.env.ADMIN_PASSWORD_RESET === "1" && envHash) {
    const [u] = await d.update(adminUsers).set({ passwordHash: envHash, active: true, failedLogins: 0, lockedUntil: null, passwordChangedAt: new Date() }).where(eq(adminUsers.username, username)).returning();
    if (u) await d.delete(adminSessions).where(eq(adminSessions.adminId, u.id));
    else await d.insert(adminUsers).values({ username, name: username, role: "admin", passwordHash: envHash });
  }
  return { ready: true as const };
}

// Best-effort per-IP limiter on top of the per-account lockout stored in the database.
const ipFails = new Map<string, { n: number; until: number }>();

export async function adminLogin(username: string, password: string, clientKey: string, code?: string) {
  const ip = ipFails.get(clientKey);
  if (ip && ip.until > Date.now()) return { ok: false as const, error: "Too many attempts. Try again in 15 minutes." };
  const boot = await ensureBootstrapAdmin();
  if (!boot.ready) return { ok: false as const, error: "Studio isn't set up yet. Set ADMIN_USERNAME and ADMIN_PASSWORD in the hosting environment, then sign in." };

  const d = await db();
  const login = username.trim();
  const [user] = await d.select().from(adminUsers).where(or(eq(adminUsers.username, login), eq(adminUsers.email, login.toLowerCase())));
  const failIp = () => {
    const n = (ip?.n ?? 0) + 1;
    ipFails.set(clientKey, { n, until: n >= MAX_FAILS * 2 ? Date.now() + LOCK_MINUTES * 60_000 : 0 });
  };
  if (!user) {
    await verifyPassword(password, DUMMY_HASH);
    failIp();
    return { ok: false as const, error: "Wrong username or password." };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) return { ok: false as const, error: `This account is locked after too many wrong passwords. Try again after ${user.lockedUntil.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.` };
  const good = await verifyPassword(password, user.passwordHash);
  if (!good || !user.active) {
    failIp();
    if (!good) {
      const fails = user.failedLogins + 1;
      await d.update(adminUsers).set({ failedLogins: fails >= MAX_FAILS ? 0 : fails, lockedUntil: fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null }).where(eq(adminUsers.id, user.id));
      await d.insert(auditLog).values({ actorEmail: user.username, action: fails >= MAX_FAILS ? "admin.locked" : "admin.login_failed", targetType: "admin", targetId: user.id, details: {} });
      if (fails >= MAX_FAILS) await notifyAdminsOfRisk(`Studio account locked: ${user.name}`, `${MAX_FAILS} wrong passwords in a row for ${user.username}. It is locked for ${LOCK_MINUTES} minutes.`);
      else if (fails === 3) await notifyAdminsOfRisk(`Wrong passwords for ${user.name}`, `3 wrong passwords in a row for ${user.username}. If it wasn't them, someone may be guessing.`);
    } else await notifyAdminsOfRisk(`Disabled account tried to sign in: ${user.name}`, `${user.username} entered the right password, but the account is disabled.`);
    return { ok: false as const, error: good ? "This Studio account is disabled." : "Wrong username or password." };
  }
  // Two-step sign-in, once the person has set it up: the 6-digit code from their authenticator app, used once.
  const [mfa] = await d.select().from(adminMfa).where(eq(adminMfa.adminId, user.id));
  if (mfa?.enabledAt) {
    if (!code?.trim()) return { ok: false as const, needCode: true as const, error: "Enter the 6-digit code from your authenticator app." };
    const step = verifyCode(openSecret(mfa.secretEnc), code);
    if (step === null || step <= mfa.lastStep) {
      failIp();
      await d.insert(auditLog).values({ actorEmail: user.username, action: "admin.mfa_failed", targetType: "admin", targetId: user.id, details: {} });
      return { ok: false as const, needCode: true as const, error: "That code didn't work. Use the newest one." };
    }
    await d.update(adminMfa).set({ lastStep: step }).where(eq(adminMfa.adminId, user.id));
  }
  ipFails.delete(clientKey);
  const sid = randomToken();
  await d.insert(adminSessions).values({ id: sha256(sid), adminId: user.id, expiresAt: new Date(Date.now() + TTL * 1000) });
  await d.update(adminUsers).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(adminUsers.id, user.id));
  await d.insert(auditLog).values({ actorEmail: user.username, action: "admin.login", targetType: "admin", targetId: user.id, details: {} });
  await notify(await adminIds(user.id), { kind: "login", title: `${user.name} signed in to Studio`, body: `${ROLE_LABEL[asRole(user.role)]} · ${user.username}`, link: "/admin/audit" });
  return { ok: true as const, token: await signToken({ sid, sub: user.id }, TTL, ADMIN_COOKIE_AUDIENCE) };
}

export const adminCookieOptions = () => ({ httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production" && !process.env.E2E, path: "/", maxAge: TTL });

export type CompanyAdmin = { id: string; username: string; name: string; role: StudioRole; sessionId: string; avatarKey?: string | null };

/** The signed-in Studio account (signature AND a live session row AND an active account), or null. */
export const getCompanyAdmin = cache(async (): Promise<CompanyAdmin | null> => {
  const claims = await verifyToken<{ sid: string; sub: string }>((await cookies()).get(ADMIN_COOKIE)?.value, ADMIN_COOKIE_AUDIENCE);
  if (!claims?.sid) return null;
  const d = await db();
  const [row] = await d
    .select({ id: adminUsers.id, username: adminUsers.username, name: adminUsers.name, role: adminUsers.role, avatarKey: adminUsers.avatarKey, active: adminUsers.active, sessionId: adminSessions.id })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
    .where(and(eq(adminSessions.id, sha256(claims.sid)), gt(adminSessions.expiresAt, new Date())));
  if (!row || !row.active || row.id !== claims.sub) return null;
  return { id: row.id, username: row.username, name: row.name, role: asRole(row.role), sessionId: row.sessionId, avatarKey: row.avatarKey };
});

export async function adminLogout(token: string | undefined) {
  const claims = await verifyToken<{ sid: string }>(token, ADMIN_COOKIE_AUDIENCE);
  if (!claims?.sid) return;
  const d = await db();
  await d.delete(adminSessions).where(eq(adminSessions.id, sha256(claims.sid)));
}

// ---------- Team management (Studio → Team) ----------

export async function listAdmins() {
  const d = await db();
  return d.select({ id: adminUsers.id, username: adminUsers.username, name: adminUsers.name, email: adminUsers.email, role: adminUsers.role, avatarKey: adminUsers.avatarKey, active: adminUsers.active, lastLoginAt: adminUsers.lastLoginAt, lockedUntil: adminUsers.lockedUntil, createdAt: adminUsers.createdAt }).from(adminUsers).orderBy(adminUsers.createdAt);
}

async function teamAudit(actor: CompanyAdmin, action: string, targetId: string, details: Record<string, unknown> = {}) {
  const d = await db();
  await d.insert(auditLog).values({ actorEmail: actor.username, action, targetType: "admin", targetId, details });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Adds a person to Studio by email, with a role and a temporary password. They sign in with the email. */
export async function createAdmin(actor: CompanyAdmin, input: { email: string; name: string; role: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 120) return { ok: false as const, error: "Enter a valid email address." };
  if (!STUDIO_ROLES.includes(input.role as StudioRole)) return { ok: false as const, error: "Choose a role." };
  const problem = passwordProblem(input.password, email.split("@")[0]);
  if (problem) return { ok: false as const, error: problem };
  const d = await db();
  const [taken] = await d.select({ id: adminUsers.id }).from(adminUsers).where(or(eq(adminUsers.username, email), eq(adminUsers.email, email)));
  if (taken) return { ok: false as const, error: "That email already has a Studio account." };
  const [row] = await d
    .insert(adminUsers)
    .values({ username: email, email, name: input.name.trim() || email, role: input.role, passwordHash: await hashPassword(input.password) })
    .onConflictDoNothing()
    .returning();
  if (!row) return { ok: false as const, error: "That email already has a Studio account." };
  await joinDefaultChannels(row.id);
  await teamAudit(actor, "admin.create", row.id, { email, role: input.role });
  await notify(await adminIds(actor.id), { kind: "security", title: `New Studio account: ${row.name}`, body: `${actor.name} added ${email} as ${ROLE_LABEL[input.role as StudioRole]}.`, link: "/admin/team" });
  return { ok: true as const };
}

/** Changes a person's role. You can't change your own, and Studio always keeps at least one active admin. */
export async function setAdminRole(actor: CompanyAdmin, id: string, role: string) {
  if (!STUDIO_ROLES.includes(role as StudioRole)) return { ok: false as const, error: "Choose a role." };
  if (id === actor.id) return { ok: false as const, error: "You can't change your own role. Ask another admin." };
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!u) return { ok: false as const, error: "Account not found." };
  if (u.role === "admin" && role !== "admin" && u.active && (await activeAdminCount()) <= 1) return { ok: false as const, error: "Keep at least one active admin." };
  await d.update(adminUsers).set({ role }).where(eq(adminUsers.id, id));
  await teamAudit(actor, "admin.role", id, { from: u.role, to: role });
  await notify(await adminIds(actor.id), { kind: "security", title: `Role changed: ${u.name}`, body: `${actor.name} changed ${u.username} from ${ROLE_LABEL[asRole(u.role)]} to ${ROLE_LABEL[role as StudioRole]}.`, link: "/admin/team" });
  return { ok: true as const, label: ROLE_LABEL[role as StudioRole] };
}

async function activeAdminCount() {
  const d = await db();
  const [{ n }] = await d.select({ n: count() }).from(adminUsers).where(and(eq(adminUsers.active, true), eq(adminUsers.role, "admin")));
  return n;
}

export async function setAdminActive(actor: CompanyAdmin, id: string, active: boolean) {
  if (!active && id === actor.id) return { ok: false as const, error: "You can't disable your own account." };
  const d = await db();
  const [target] = await d.select({ role: adminUsers.role }).from(adminUsers).where(eq(adminUsers.id, id));
  if (!active && target?.role === "admin" && (await activeAdminCount()) <= 1) return { ok: false as const, error: "Keep at least one active admin." };
  await d.update(adminUsers).set({ active, failedLogins: 0, lockedUntil: null }).where(eq(adminUsers.id, id));
  if (!active) await d.delete(adminSessions).where(eq(adminSessions.adminId, id));
  await teamAudit(actor, active ? "admin.enable" : "admin.disable", id);
  return { ok: true as const };
}

export async function resetAdminPassword(actor: CompanyAdmin, id: string, password: string) {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.id, id));
  if (!u) return { ok: false as const, error: "Account not found." };
  const problem = passwordProblem(password, u.username);
  if (problem) return { ok: false as const, error: problem };
  await d.update(adminUsers).set({ passwordHash: await hashPassword(password), passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null }).where(eq(adminUsers.id, id));
  // Ends every session of that account (except the one making the change, if it is their own).
  await d.delete(adminSessions).where(id === actor.id ? and(eq(adminSessions.adminId, id), ne(adminSessions.id, actor.sessionId)) : eq(adminSessions.adminId, id));
  await teamAudit(actor, id === actor.id ? "admin.change_password" : "admin.reset_password", id);
  return { ok: true as const };
}

export async function changeOwnPassword(actor: CompanyAdmin, current: string, next: string) {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.id, actor.id));
  if (!u || !(await verifyPassword(current, u.passwordHash))) return { ok: false as const, error: "Your current password is wrong." };
  if (current === next) return { ok: false as const, error: "Choose a new password." };
  return resetAdminPassword(actor, actor.id, next);
}

/** True while the signed-in account still uses the development password (never true on a deployed site). */
export async function usesDevPassword(adminId: string) {
  const d = await db();
  const [u] = await d.select({ h: adminUsers.passwordHash }).from(adminUsers).where(eq(adminUsers.id, adminId));
  return u?.h === DEV_HASH;
}


// ---------- Two-step sign-in setup ----------

export async function mfaStatus(adminId: string) {
  const d = await db();
  const [row] = await d.select().from(adminMfa).where(eq(adminMfa.adminId, adminId));
  return { enabled: !!row?.enabledAt };
}

/** Starts (or restarts) setup: a new secret, not active until a code from the app confirms it. */
export async function startMfaSetup(adminId: string, username: string) {
  const secret = newSecret();
  const d = await db();
  const [row] = await d.select().from(adminMfa).where(eq(adminMfa.adminId, adminId));
  if (row?.enabledAt) return null;
  await d.insert(adminMfa).values({ adminId, secretEnc: sealSecret(secret) }).onConflictDoUpdate({ target: adminMfa.adminId, set: { secretEnc: sealSecret(secret), enabledAt: null, lastStep: 0 } });
  return { secret, uri: otpauthUri(secret, username) };
}

export async function confirmMfa(adminId: string, code: string) {
  const d = await db();
  const [row] = await d.select().from(adminMfa).where(eq(adminMfa.adminId, adminId));
  if (!row || row.enabledAt) return false;
  const step = verifyCode(openSecret(row.secretEnc), code);
  if (step === null) return false;
  await d.update(adminMfa).set({ enabledAt: new Date(), lastStep: step }).where(eq(adminMfa.adminId, adminId));
  await d.insert(auditLog).values({ actorAdminId: adminId, action: "admin.mfa_enabled", targetType: "admin", targetId: adminId, details: {} });
  return true;
}

/** Turning it off needs the current password. */
export async function disableMfa(adminId: string, password: string) {
  const d = await db();
  const [u] = await d.select().from(adminUsers).where(eq(adminUsers.id, adminId));
  if (!u || !(await verifyPassword(password, u.passwordHash))) return false;
  await d.delete(adminMfa).where(eq(adminMfa.adminId, adminId));
  await d.insert(auditLog).values({ actorAdminId: adminId, action: "admin.mfa_disabled", targetType: "admin", targetId: adminId, details: {} });
  return true;
}
