// Captures screenshots and axe results for the main pages at three widths in light and dark.
// Usage: node scripts/audit/capture.mjs <baseURL> <outDir> [legacy]
// "legacy" uses the pre-revamp sign-in and join screens (for the baseline).
import { chromium } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";

const [base, out, mode] = process.argv.slice(2);
const legacy = mode === "legacy";
const SIZES = { phone: { width: 390, height: 844 }, chromebook: { width: 1366, height: 768 }, desktop: { width: 1440, height: 900 } };
fs.mkdirSync(path.join(out, "shots"), { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const stamp = Date.now().toString(36);

async function teacher() {
  const ctx = await browser.newContext({ baseURL: base, viewport: SIZES.desktop });
  const page = await ctx.newPage();
  await page.goto("/signin?next=/dashboard");
  await page.getByRole("link", { name: /continue with google/i }).click();
  await page.getByLabel("Teacher email").fill(`audit-${stamp}@audit.test`);
  await page.getByLabel("Display name").fill("Ada Rivera");
  await page.getByRole("button", { name: /continue as this teacher/i }).click();
  await page.waitForURL(/onboarding/);
  await page.getByLabel("School name").fill(`Audit School ${stamp}`);
  await page.locator("form:has(#school-name) input[name=agree]").check();
  await page.getByRole("button", { name: /create school/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
  await page.goto("/classes");
  await page.locator("#class-name").fill("Period 3 Science");
  await page.getByRole("button", { name: /create class/i }).click();
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}/);
  const classPath = new URL(page.url()).pathname;
  const code = (await page.locator("[data-class-code], .sx-ticket, code").first().innerText()).replace(/\s|-/g, "");
  return { ctx, page, classPath, code };
}

async function student(code) {
  const ctx = await browser.newContext({ baseURL: base, viewport: SIZES.desktop });
  const page = await ctx.newPage();
  await page.goto("/join");
  await page.locator("#class-code").fill(code);
  if (!legacy) {
    await page.getByRole("button", { name: /^(join|next|continue)/i }).first().click();
    const name = page.getByLabel(/first name/i);
    if (await name.isVisible().catch(() => false)) { await name.fill("Maya"); await page.getByLabel(/last initial/i).fill("R"); }
  }
  await page.getByRole("button", { name: /join/i }).first().click();
  await page.waitForURL(/\/class$/);
  return { ctx, page };
}

const t = await teacher();
const s = await student(t.code);
const visits = [
  ["home", null, "/"], ["signin", null, "/signin"], ["join", null, "/join"], ["demo", null, "/demo"], ["plans", null, "/plans"], ["privacy", null, "/privacy"],
  ["dashboard", t, "/dashboard"], ["classes", t, "/classes"], ["class", t, t.classPath], ["kit", t, "/kits/luminol"], ["lesson", t, "/lessons/luminol-a1-why-it-glows"],
  ...(legacy ? [] : [["library", t, "/library"], ["class-results", t, `${t.classPath}?tab=results`], ["class-students", t, `${t.classPath}?tab=students`]]),
  ["student-home", s, "/class"],
];
const anon = await browser.newContext({ baseURL: base });
const results = [];
for (const [label, who, url] of visits) {
  const ctx = who ? who.ctx : anon;
  const page = await ctx.newPage();
  const errors = [];
  let checking = false; // axe re-fetches cross-origin stylesheets, which the site's CSP blocks: not a page error
  page.on("console", (m) => !checking && m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [size, vp] of Object.entries(SIZES)) {
      await page.setViewportSize(vp);
      const res = await page.goto(url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-in")));
      await page.screenshot({ path: path.join(out, "shots", `${label}.${size}.${scheme}.png`), fullPage: size !== "phone" ? true : true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      checking = true;
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      checking = false;
      results.push({ label, url, size, scheme, status: res?.status(), overflowPx: overflow, violations: axe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target.join(" ") })) });
    }
  }
  results.filter((r) => r.label === label).forEach((r) => (r.consoleErrors = errors));
  await page.close();
}
fs.writeFileSync(path.join(out, "axe.json"), JSON.stringify(results, null, 1));
fs.writeFileSync(path.join(out, "cookies.json"), JSON.stringify({ teacher: await t.ctx.cookies(), student: await s.ctx.cookies(), classPath: t.classPath }));
const bad = results.filter((r) => r.violations.length || r.overflowPx > 0 || r.consoleErrors?.length);
console.log(`${results.length} page states, ${results.reduce((n, r) => n + r.violations.length, 0)} axe violations, ${results.filter((r) => r.overflowPx > 0).length} with sideways scroll`);
for (const r of bad) console.log(` ${r.label} ${r.size} ${r.scheme}: ${r.violations.map((v) => `${v.id}×${v.nodes} [${v.sample}]`).join(", ")}${r.overflowPx > 0 ? ` overflow ${r.overflowPx}px` : ""}${r.consoleErrors?.length ? ` console: ${r.consoleErrors[0]}` : ""}`);
await browser.close();
