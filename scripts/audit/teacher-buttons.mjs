// Every button and link on the teacher side goes somewhere real, and the key ones go where their label says.
// Signs in a fresh teacher (school, 30-day trial, one class with a student), visits every teacher page and tab,
// follows every internal link (GET, signed in) and fails on any error page; then checks named buttons' targets and
// drives the Curie corner widget end to end. Usage: node scripts/audit/teacher-buttons.mjs <baseURL> [outDir]
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [base, out] = process.argv.slice(2);
if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ baseURL: base, viewport: { width: 1366, height: 900 } });
const p = await ctx.newPage();
const problems = [];
const errors = [];
p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
p.on("console", (m) => m.type() === "error" && !/favicon|DevTools|Permissions-Policy/.test(m.text()) && errors.push(m.text().slice(0, 200)));

// ---------- a teacher with a class ----------
const stamp = Date.now().toString(36);
await p.goto("/signin?as=teacher");
await p.getByRole("link", { name: /continue with google/i }).click();
await p.getByLabel("Teacher email").fill(`btn-${stamp}@btn-${stamp}.test`);
await p.getByLabel("Display name").fill("Bea Button");
await p.getByRole("button", { name: /continue as this teacher/i }).click();
await p.waitForURL(/onboarding/);
await p.getByText("Teacher", { exact: true }).click();
await p.getByRole("button", { name: /continue/i }).click();
await p.getByLabel("School name").fill(`Button School ${stamp}`);
await p.locator("form:has(#school-name) input[name=agree]").check();
await p.getByRole("button", { name: /create school/i }).click();
await p.waitForURL(/\/(dashboard|teach)(\?|$)/);
await p.goto("/plans");
await p.getByRole("button", { name: /start 30-day free trial/i }).click();
await p.waitForLoadState("networkidle");
await p.goto("/classes");
await p.getByLabel(/class name/i).first().fill("Period 3 Science");
await p.getByRole("button", { name: /create class/i }).click();
await p.waitForURL(/\/classes\/[0-9a-f-]{36}/);
const classUrl = new URL(p.url()).pathname;

// ---------- every teacher page and tab: follow every internal link ----------
const pages = ["/dashboard", "/classes", classUrl, `${classUrl}?tab=students`, `${classUrl}?tab=results`, `${classUrl}?tab=settings`, "/library", "/orders", "/training", "/lessons/luminol-a0-predict", "/account", "/curie/teaching", "/redeem", "/plans"];
const seen = new Map();
for (const path of pages) {
  const res = await p.goto(path, { waitUntil: "networkidle" });
  if (!res || res.status() >= 400) problems.push(`${path}: page itself returned ${res?.status()}`);
  if (out) await p.screenshot({ path: `${out}/${path.replace(/[^a-z0-9]+/gi, "_") || "root"}.jpg`, type: "jpeg", quality: 55, fullPage: true });
  const links = await p.$$eval("a[href]", (as) => as.map((a) => ({ href: a.getAttribute("href"), text: (a.textContent || a.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 50) })));
  for (const l of links) {
    if (!l.href || l.href.startsWith("http") || l.href.startsWith("mailto:") || l.href.startsWith("#") || l.href.startsWith("/api/auth")) continue;
    const url = new URL(l.href, base + path);
    const key = url.pathname + url.search;
    if (seen.has(key)) continue;
    const r = await p.request.get(url.href, { maxRedirects: 5 });
    const body = r.status() < 400 ? await r.text() : "";
    const notFound = r.status() >= 400 || /This page could not be found|Page not found|<title>[^<]*not found/i.test(body);
    seen.set(key, notFound ? r.status() : 0);
    if (notFound) problems.push(`${path}: "${l.text}" → ${key} is broken (${r.status()})`);
  }
}

// ---------- key buttons go where they say ----------
const expect = async (page, name, to) => {
  await p.goto(page, { waitUntil: "networkidle" });
  const link = p.getByRole("link", { name }).first();
  if (!(await link.count())) return problems.push(`${page}: no "${name}" link`);
  const href = await link.getAttribute("href");
  if (!to.test(href ?? "")) problems.push(`${page}: "${name}" goes to ${href}, expected ${to}`);
};
await expect("/dashboard", /^Order kits$/, /^\/orders/);
await expect("/dashboard", /^Activate a kit$/, /^\/redeem/);
await expect("/dashboard", /^New class$/, /^\/classes#new/);
await expect("/dashboard", /All classes/, /^\/classes$/);
await expect("/dashboard", /^Library/, /^\/library/);
await expect("/dashboard", /^Open/, /^\/orders/);
await expect("/dashboard", /See plans|Manage/, /^\/plans/);
await expect(classUrl, /Show on the board/, /\/share$/);
// the home search box goes to the library with the words
await p.goto("/dashboard");
await p.getByLabel("Find a lesson").fill("luminol");
await p.getByLabel("Find a lesson").press("Enter");
await p.waitForURL(/\/library\?q=luminol/);
// /classes#new lands on the create-class form
await p.goto("/classes#new");
if (!(await p.locator("#new").count())) problems.push(`/classes#new: no element with id "new"`);

// ---------- the Curie button stays in the corner while the page scrolls ----------
await p.goto("/library", { waitUntil: "networkidle" });
const fab = p.getByRole("button", { name: /Ask Curie/ });
await fab.waitFor();
const before = await fab.boundingBox();
await p.mouse.wheel(0, 1500);
await p.waitForTimeout(600);
const after = await fab.boundingBox();
if (!before || !after || Math.abs(before.y - after.y) > 1 || Math.abs(before.x - after.x) > 1) problems.push(`Curie button moved when scrolling: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
const vp = p.viewportSize();
if (after && (after.x + after.width < vp.width - 60 || after.y + after.height < vp.height - 60)) problems.push(`Curie button isn't in the bottom-right corner: ${JSON.stringify(after)}`);

// ---------- the Curie corner widget ----------
await p.goto("/dashboard", { waitUntil: "networkidle" });
const launcher = p.getByRole("button", { name: /Ask Curie/ });
await launcher.click();
const card = p.getByRole("dialog", { name: /Curie/ });
await card.waitFor();
const box = await card.boundingBox();
const vw = p.viewportSize();
if (!box || box.width > vw.width * 0.4 || box.height > vw.height * 0.8) problems.push(`Curie card takes too much screen: ${JSON.stringify(box)}`);
if (out) await p.screenshot({ path: `${out}/curie-open.jpg`, type: "jpeg", quality: 60 });
await card.getByRole("button", { name: /What do I need to order/ }).click();
await card.getByRole("button", { name: "Confirm" }).first().waitFor({ timeout: 20000 }).catch(() => problems.push("Curie: no Confirm card for 'What do I need to order'"));
if (out) await p.screenshot({ path: `${out}/curie-card.jpg`, type: "jpeg", quality: 60 });
if (await card.getByRole("button", { name: "Confirm" }).count()) {
  await card.getByRole("button", { name: "Confirm" }).first().click();
  await card.getByRole("status").filter({ hasText: /school cart/ }).first().waitFor({ timeout: 10000 }).catch(() => problems.push("Curie: Confirm didn't add to the school cart"));
}
await p.keyboard.press("Escape");
if (await card.count()) problems.push("Curie: Esc didn't close the card");
await p.goto("/orders", { waitUntil: "networkidle" });
if (!(await p.getByText(/Luminol/).first().count())) problems.push("Orders: the item Curie added isn't in the school cart");

console.log(`links checked: ${seen.size}`);
console.log(problems.length ? `PROBLEMS:\n- ${problems.join("\n- ")}` : "every link and button checked: ok");
console.log(`console errors: ${errors.length ? errors.join(" | ") : "none"}`);
await b.close();
process.exitCode = problems.length || errors.length ? 1 : 0;
