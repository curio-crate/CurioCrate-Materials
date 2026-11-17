// Lighthouse scores for the main pages. Usage: node scripts/audit/lighthouse.mjs <baseURL> <outDir>
// Signed-in pages use the cookies saved by capture.mjs. Default Lighthouse settings (mobile, throttled).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [base, out] = process.argv.slice(2);
const jar = JSON.parse(fs.readFileSync(path.join(out, "cookies.json"), "utf8"));
const cookie = (who) => JSON.stringify({ Cookie: jar[who].map((c) => `${c.name}=${c.value}`).join("; ") });
const pages = [["home", "/"], ["signin", "/signin"], ["join", "/join"], ["demo", "/demo"], ["dashboard", "/dashboard", "teacher"], ["class", jar.classPath, "teacher"], ["student-home", "/class", "student"]];
const rows = [];
for (const [label, url, who] of pages) {
  const file = path.join(out, `lh-${label}.json`);
  const args = ["lighthouse", base + url, "--quiet", "--output=json", `--output-path=${file}`, "--only-categories=performance,accessibility,best-practices", "--chrome-flags=--headless=new"];
  if (who) args.push(`--extra-headers=${cookie(who)}`);
  try {
    execFileSync("npx", args, { stdio: "ignore", timeout: 180000 });
    const r = JSON.parse(fs.readFileSync(file, "utf8"));
    const s = (k) => Math.round((r.categories[k]?.score ?? 0) * 100);
    rows.push({ page: label, performance: s("performance"), accessibility: s("accessibility"), bestPractices: s("best-practices"), lcpMs: Math.round(r.audits["largest-contentful-paint"].numericValue), cls: +r.audits["cumulative-layout-shift"].numericValue.toFixed(3), tbtMs: Math.round(r.audits["total-blocking-time"].numericValue) });
    fs.unlinkSync(file);
  } catch (e) {
    rows.push({ page: label, error: String(e).slice(0, 120) });
  }
}
fs.writeFileSync(path.join(out, "lighthouse.json"), JSON.stringify(rows, null, 1));
console.table(rows);
