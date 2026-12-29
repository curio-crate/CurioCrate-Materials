// Performance budgets (PLAN.md §6): LCP < 2.0 s, INP < 200 ms, CLS < 0.05, first-load JS < 170 KB gzipped,
// on a throttled mid-tier device (Lighthouse's mobile profile: 4x slower CPU, 150 ms latency, 1.6 Mbps down),
// cold cache, Chromebook-sized window. Run against a production build (`npm run build && npx next start`), never dev.
// Usage: node scripts/audit/perf.mjs <baseURL> [--json out.json]
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [base, ...rest] = process.argv.slice(2);
const jsonOut = rest[rest.indexOf("--json") + 1] && rest.includes("--json") ? rest[rest.indexOf("--json") + 1] : null;
const BUDGET = { lcp: 2000, inp: 200, cls: 0.05, jsKb: 170 };

// What to measure, and one real tap on each page for the interaction delay.
const PAGES = [
  { name: "Home", path: "/", tap: "button[aria-label*='Next'], [data-kit-card] button, main button" },
  { name: "Kit page", path: "/kits/luminol", tap: "main button, main summary" },
  { name: "Demo lab", path: "/demo", tap: "main button" },
  { name: "Teacher home", path: "/dashboard", tap: "main button, main summary", signedIn: true },
  { name: "Order", path: "/order/luminol", tap: "button[aria-label*='more'], button[aria-label*='More'], main button", signedIn: true },
];

const observe = () => {
  const m = { lcp: 0, cls: 0, inp: 0 };
  window.__perf = m;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (m.lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (m.cls += e.value))).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.interactionId && (m.inp = Math.max(m.inp, e.duration)))).observe({ type: "event", durationThreshold: 16, buffered: true });
};

const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } });
await ctx.addInitScript(observe);

// A signed-in teacher with a school, set up without throttling.
{
  const p = await ctx.newPage();
  const stamp = Date.now().toString(36);
  await p.goto("/signin?as=teacher");
  await p.getByRole("link", { name: /continue with google/i }).click();
  await p.getByLabel("Teacher email").fill(`perf-${stamp}@perf-${stamp}.test`);
  await p.getByLabel("Display name").fill("Pat Perf");
  await p.getByRole("button", { name: /continue as this teacher/i }).click();
  await p.waitForURL(/onboarding/);
  await p.getByText("Teacher", { exact: true }).click();
  await p.getByRole("button", { name: /continue/i }).click();
  await p.getByLabel("School name").fill(`Perf School ${stamp}`);
  await p.locator("form:has(#school-name) input[name=agree]").check();
  await p.getByRole("button", { name: /create school/i }).click();
  await p.waitForURL(/dashboard/);
  // warm the server (first render compiles nothing in production, but primes the database)
  for (const pg of PAGES) await p.goto(pg.path);
  await p.close();
}

const rows = [];
for (const pg of PAGES) {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.goto(pg.path, { waitUntil: "load" });
    await p.waitForTimeout(2500);
    const t = p.locator(pg.tap).first();
    if (await t.count()) await t.click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(1200);
    const r = await p.evaluate(() => {
      const js = performance
        .getEntriesByType("resource")
        .filter((e) => e.initiatorType === "script" || /\.js(\?|$)/.test(e.name))
        .reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), 0);
      return { ...window.__perf, jsKb: js / 1024 };
    });
    runs.push(r);
    await p.close();
  }
  const med = (k) => runs.map((r) => r[k]).sort((a, z) => a - z)[1];
  rows.push({ page: pg.name, path: pg.path, lcp: Math.round(med("lcp")), inp: Math.round(med("inp")), cls: +med("cls").toFixed(3), jsKb: Math.round(med("jsKb")) });
}
await b.close();

const ok = (r) => r.lcp < BUDGET.lcp && r.inp < BUDGET.inp && r.cls < BUDGET.cls && r.jsKb < BUDGET.jsKb;
console.log(`page              LCP ms  INP ms   CLS    JS KB   (budget ${BUDGET.lcp} / ${BUDGET.inp} / ${BUDGET.cls} / ${BUDGET.jsKb})`);
for (const r of rows) console.log(`${r.page.padEnd(16)} ${String(r.lcp).padStart(7)} ${String(r.inp).padStart(7)} ${String(r.cls).padStart(6)} ${String(r.jsKb).padStart(7)}   ${ok(r) ? "pass" : "FAIL"}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ budget: BUDGET, rows }, null, 2));
process.exitCode = rows.every(ok) ? 0 : 1;
