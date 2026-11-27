// The new teacher side (teacher_v2) end to end in Chrome: sets up a teacher (school, free trial so the kit is
// unlocked, three classes, a few students), screenshots Teach, a lesson, Orders and Curie at 1366x768, 390, 768 and
// 1440 in light and dark, runs the five-task test with click counts, and checks Teach doesn't scroll at 1366x768.
// Usage: node scripts/audit/teach-v2.mjs <baseURL> <outDir> [--quick]   (--quick: 1366 light only)
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [base, out] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const quick = process.argv.includes("--quick");
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const errors = [];
const watch = (p) => {
  p.on("console", (m) => m.type() === "error" && !/favicon|Download the React DevTools/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  p.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 200)));
};

// ---------- set up a teacher ----------
const ctx = await b.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
const p = await ctx.newPage();
watch(p);
const stamp = Date.now().toString(36);
await p.goto("/signin?as=teacher");
await p.getByRole("link", { name: /continue with google/i }).click();
await p.getByLabel("Teacher email").fill(`teach-${stamp}@teach-${stamp}.test`);
await p.getByLabel("Display name").fill("Jordan Yoon");
await p.getByRole("button", { name: /continue as this teacher/i }).click();
await p.waitForURL(/onboarding/);
await p.getByText("Teacher", { exact: true }).click();
await p.getByRole("button", { name: /continue/i }).click();
await p.getByLabel("School name").fill(`Fedde Middle ${stamp}`);
await p.locator("form:has(#school-name) input[name=agree]").check();
await p.getByRole("button", { name: /create school/i }).click();
await p.waitForURL(/\/(teach|dashboard)(\?|$)/);
await p.screenshot({ path: `${out}/00-empty.jpg`, type: "jpeg", quality: 60 });
await p.goto("/plans");
await p.getByRole("button", { name: /start 30-day free trial/i }).click();
await p.waitForLoadState("networkidle");
await p.goto("/teach");
await p.getByLabel("Class name").fill("Period 1");
await p.getByRole("button", { name: "Create class" }).click();
await p.waitForURL(/class=/);
for (const name of ["Period 2", "Period 4"]) {
  // In dev mode the page can still be hydrating; open the form until its field shows.
  for (let i = 0; i < 5 && !(await p.getByLabel("New class name").isVisible()); i++) {
    await p.getByText("+ Class").click();
    await p.waitForTimeout(400);
  }
  await p.getByLabel("New class name").fill(name);
  await p.getByRole("button", { name: "Add", exact: true }).click();
  await p.waitForLoadState("networkidle");
}
// students join Period 2
await p.getByRole("link", { name: "Period 2", exact: true }).click();
await p.waitForLoadState("networkidle");
await p.locator('a[aria-current="page"]', { hasText: "Period 2" }).waitFor(); // the switch has landed
const code = (await p.getByTestId("join-code").first().innerText()).trim();
for (let i = 0; i < 4; i++) {
  const s = await (await b.newContext({ baseURL: base })).newPage();
  await s.goto(`/join/${code}`);
  if (await s.locator("#first").isVisible()) {
    await s.locator("#first").fill(["Maya", "Leo", "Ana", "Sam"][i]);
    await s.locator("#initial").fill("R");
  }
  await s.getByRole("button", { name: /join class/i }).click();
  await s.waitForURL(/\/class/, { timeout: 30000 }); // joined
  await s.waitForLoadState("networkidle");
  await s.context().close();
}

// ---------- the five-task test ----------
let clicks = 0;
const click = async (loc) => {
  clicks++;
  await loc.click();
  await p.waitForLoadState("networkidle");
};
const task = async (name, fn) => {
  await p.goto("/teach");
  clicks = 0;
  const t0 = Date.now();
  const ok = await fn().then(() => true).catch((e) => (console.log(`  ${name}: ${String(e).slice(0, 160)}`), false));
  console.log(`task ${name}: ${ok ? "done" : "FAILED"} in ${clicks} clicks, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { name, ok, clicks };
};
const results = [];
results.push(
  await task("1. Start the next lesson for Period 2", async () => {
    await click(p.getByRole("link", { name: "Period 2", exact: true }));
    await click(p.getByRole("link", { name: "Teach it" }));
    await p.getByRole("button", { name: "Present" }).waitFor({ timeout: 5000 });
  }),
);
results.push(
  await task("2. Find and copy the class code", async () => {
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    await click(p.getByRole("button", { name: "Copy" }).first());
    await p.getByText("Copied").first().waitFor({ timeout: 3000 });
  }),
);
results.push(
  await task("3. See who finished A.3", async () => {
    await click(p.getByRole("link", { name: /See results/ }));
    await p.getByRole("dialog").getByRole("columnheader", { name: "A.3" }).waitFor({ timeout: 5000 });
  }),
);
results.push(
  await task("4. Add refills for all my classes to the school cart", async () => {
    await click(p.getByRole("link", { name: /^A\.3 / }).first());
    await click(p.getByRole("tab", { name: "Prep" }));
    await click(p.getByRole("button", { name: /for all my classes to the school cart/ }));
    await p.getByText(/in the school cart|Added/).first().waitFor({ timeout: 5000 });
  }),
);
results.push(
  await task("5. See what our school has ordered and when it arrives", async () => {
    await click(p.getByRole("link", { name: "Orders", exact: true }));
    await p.getByRole("heading", { name: /On the way/ }).waitFor({ timeout: 5000 });
  }),
);
results.push(
  await task("4b. Same, through Curie", async () => {
    await click(p.getByRole("link", { name: "What do I need to order?" }));
    await p.getByRole("button", { name: "Confirm" }).first().waitFor({ timeout: 20000 });
    await p.screenshot({ path: `${out}/curie-card.jpg`, type: "jpeg", quality: 60 });
    await click(p.getByRole("button", { name: "Confirm" }).first());
    await p.getByRole("status").filter({ hasText: /school cart/ }).first().waitFor({ timeout: 10000 });
    await p.screenshot({ path: `${out}/curie-confirmed.jpg`, type: "jpeg", quality: 60 });
  }),
);
fs.writeFileSync(`${out}/five-tasks.json`, JSON.stringify(results, null, 2));

// ---------- no vertical scroll on Teach at 1366x768 ----------
await p.goto("/teach");
const scroll = await p.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
console.log(`Teach at 1366x768: ${scroll <= 0 ? "no scroll" : `scrolls ${scroll}px`}`);

// ---------- screenshots ----------
const state = await ctx.storageState();
const sizes = quick ? [[1366, 768]] : [[1366, 768], [390, 844], [768, 1024], [1440, 900]];
const themes = quick ? ["light"] : ["light", "dark"];
const pages = [
  ["teach", "/teach"],
  ["lesson", "/lessons/luminol-a3-find-your-limit"],
  ["prep", "/lessons/luminol-a3-find-your-limit?tab=prep"],
  ["orders", "/orders"],
  ["curie", "/curie"],
];
for (const [w, h] of sizes)
  for (const theme of themes) {
    const c2 = await b.newContext({ baseURL: base, viewport: { width: w, height: h }, storageState: state, colorScheme: theme });
    await c2.addCookies([{ name: "cc_theme", value: theme, url: base }]);
    const q = await c2.newPage();
    watch(q);
    for (const [name, path] of pages) {
      await q.goto(path, { waitUntil: "networkidle" });
      await q.screenshot({ path: `${out}/${name}-${w}-${theme}.jpg`, type: "jpeg", quality: 60, fullPage: true });
    }
    await c2.close();
  }
console.log(`console errors: ${errors.length ? errors.join(" | ") : "none"}`);
await b.close();
process.exitCode = results.every((r) => r.ok) && !errors.length ? 0 : 1;
