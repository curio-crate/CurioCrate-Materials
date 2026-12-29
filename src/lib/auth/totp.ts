import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "../env";
import { brand } from "@/config/brand";

// Time-based one-time codes (RFC 6238, the 6-digit codes authenticator apps show), with no extra package.

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf: Buffer) {
  let bits = 0,
    value = 0,
    out = "";
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function unbase32(s: string) {
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    const i = B32.indexOf(c);
    if (i < 0) continue;
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32(randomBytes(20));

export function codeAt(secret: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

export const stepNow = (now = Date.now()) => Math.floor(now / 30_000);

/** The matching step (±1 step for clock drift), or null. Callers refuse steps at or before the last one used. */
export function verifyCode(secret: string, code: string, now = Date.now()) {
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return null;
  for (const d of [0, -1, 1]) {
    const step = stepNow(now) + d;
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(c))) return step;
  }
  return null;
}

export const otpauthUri = (secret: string, account: string) => `otpauth://totp/${encodeURIComponent(`{brand.studioName}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(`${brand.studioName}`)}&digits=6&period=30`;

const key = () => createHash("sha256").update(`admin-mfa|${env.sessionSecret()}`).digest();
export function sealSecret(secret: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function openSecret(sealed: string) {
  const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const dcp = createDecipheriv("aes-256-gcm", key(), iv);
  dcp.setAuthTag(tag);
  return Buffer.concat([dcp.update(enc), dcp.final()]).toString("utf8");
}
