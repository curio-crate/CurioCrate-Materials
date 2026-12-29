import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { brand } from "@/config/brand";

// Workspace email (digests, invitations). Sent through Resend when RESEND_API_KEY is set. Without it, in development
// and tests, each email is written to .media/outbox/*.eml (EMAIL_OUTBOX_DIR overrides) so it can be read; on the live
// site without a key nothing is sent and the account page says so.

export type Email = { to: string; subject: string; text: string; html?: string };

export const emailConfigured = () => !!process.env.RESEND_API_KEY?.trim();
const outboxDir = () => process.env.EMAIL_OUTBOX_DIR?.trim() || path.join(process.cwd(), ".media", "outbox");
const from = () => process.env.EMAIL_FROM?.trim() || `${brand.studioName} <studio@${new URL(brand.domains.studio).hostname.split(".").slice(-2).join(".")}>`;

export async function sendEmail(e: Email): Promise<{ ok: boolean; via: "resend" | "outbox" | "none" }> {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.to)) return { ok: false, via: "none" };
  if (emailConfigured()) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: from(), to: [e.to], subject: e.subject, text: e.text, html: e.html }),
        signal: AbortSignal.timeout(8000),
      });
      return { ok: r.ok, via: "resend" };
    } catch (err) {
      console.error("email failed", err);
      return { ok: false, via: "resend" };
    }
  }
  if (process.env.VERCEL_ENV === "production") return { ok: false, via: "none" };
  const dir = outboxDir();
  await mkdir(dir, { recursive: true });
  const eml = [`From: ${from()}`, `To: ${e.to}`, `Subject: ${e.subject}`, `Date: ${new Date().toUTCString()}`, "Content-Type: text/plain; charset=utf-8", "", e.text].join("\r\n");
  await writeFile(path.join(dir, `${Date.now()}-${randomUUID().slice(0, 8)}.eml`), eml, "utf8");
  return { ok: true, via: "outbox" };
}
