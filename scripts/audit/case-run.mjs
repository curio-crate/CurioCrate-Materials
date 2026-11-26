// Plays Case LMN-2026 (the Luminol lab) from the first briefing page to the signed certificate in Chrome, using only
// what a student would click, and screenshots every step. Exits non-zero if it gets stuck or the page logs errors.
// Usage: node scripts/audit/case-run.mjs <url> <outDir> [width=1440] [--tap] [--teacher]
//   --tap: use the bench, not the buttons. --teacher: sign in as a new local test teacher first (for the full case at
//   /labs/luminol-limit; /demo needs no sign-in).
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [url, out, width = "1440"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const theme = process.argv.find((a) => a.startsWith("--theme="))?.slice(8);
const viaBench = process.argv.includes("--tap");
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: +width, height: +width < 500 ? 844 : +width < 1100 ? 1024 : 900 }, colorScheme: theme === "dark" ? "dark" : "light" });
if (theme) await ctx.addCookies([{ name: "cc_theme", value: theme, url }]);
const p = await ctx.newPage();
const errors = [];
p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
p.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 300)));

if (process.argv.includes("--teacher")) {
  const stamp = Date.now().toString(36);
  await p.goto(new URL("/signin?as=teacher", url).href);
  await p.getByRole("link", { name: /continue with google/i }).click();
  await p.getByLabel("Teacher email").fill(`case-${stamp}@case-${stamp}.test`);
  await p.getByLabel("Display name").fill("Casey Run");
  await p.getByRole("button", { name: /continue as this teacher/i }).click();
  await p.waitForURL(/onboarding|dashboard/);
}
await p.goto(url, { waitUntil: "networkidle" });
const lab = p.locator('section[aria-label^="Luminol Field Manual"]');
await lab.scrollIntoViewIfNeeded();
const panel = lab.locator('aside[aria-label="Case panel"]');
const left = lab.locator(":scope > div").nth(1);
let shot = 0;
const snap = async (name) => {
  await p.waitForTimeout(350);
  await lab.screenshot({ path: `${out}/${String(++shot).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.jpg`, type: "jpeg", quality: 62 });
};
const click = async (loc) => {
  await loc.scrollIntoViewIfNeeded();
  await loc.click();
};
const btn = (root, name) => root.getByRole("button", { name });
const lastTitle = { v: "" };

for (let i = 0; i < 400; i++) {
  const title = (await panel.locator("h2").first().innerText().catch(() => "")).trim();
  if (title !== lastTitle.v) {
    await snap(title || "page");
    lastTitle.v = title;
  }
  if (/case file closed|glow is evidence/i.test(title)) break;
  const primary = panel.locator("button").filter({ hasText: "→" }).first();

  // Story pages
  if (await btn(panel, /^Continue/).count()) {
    await click(btn(panel, /^Continue/));
    continue;
  }
  // Kit check: tick every item, reading each close-up
  if (/tick it off/i.test(title)) {
    const items = panel.locator('button[aria-pressed="false"]');
    if (await items.count()) {
      await click(items.first());
      const dlg = p.getByRole("dialog");
      if (!shot || !fs.readdirSync(out).some((f) => f.includes("inspector"))) await snap("inspector");
      await click(dlg.getByRole("button", { name: /put it back/i }));
      continue;
    }
    await click(primary);
    continue;
  }
  // Predictions: circle three wells on the map, answer both questions
  if (/predictions locked/i.test(title)) {
    for (const n of [1, 2, 6]) await click(left.getByRole("checkbox", { name: new RegExp(`^Well ${n}:`) }));
    await click(left.getByRole("radio", { name: "No, we'll differ" }));
    await click(left.getByRole("radio", { name: "Dana" }));
    await snap("predict-filled");
    await click(left.getByRole("button", { name: /lock my predictions/i }));
    continue;
  }
  if (/one board/i.test(title)) {
    for (const n of [1, 2, 3]) await click(left.locator("button[aria-pressed]").nth(n - 1));
    await snap("board-picked");
    await click(left.getByRole("button", { name: /send wells/i }));
    continue;
  }
  if (/what lit up/i.test(title)) {
    await click(left.getByRole("button", { name: /pin it/i }));
    continue;
  }
  if (/work it out/i.test(title)) {
    const answers = { Dana: [0, 0, 0], Theo: [1, 1, 1], Priya: [0, 0, 1] };
    for (const [who, rows] of Object.entries(answers))
      for (const [r, v] of rows.entries()) {
        const group = left.getByRole("radiogroup").filter({ hasText: "" }).locator(`xpath=.`);
        void group;
        const g = left.locator(`[role=radiogroup][aria-label^="${who}"]`).nth(r);
        await click(g.getByRole("radio", { name: v ? "YES" : "NO" }));
      }
    await snap("grid-filled");
    await click(left.getByRole("button", { name: "Theo Marchetti" }));
    continue;
  }
  if (/crack the locker|evidence locker/i.test(title)) {
    for (const d of "1130") await click(left.getByRole("button", { name: d, exact: true }));
    await snap("locker-code");
    await click(left.getByRole("button", { name: /^Try/ }));
    continue;
  }
  if (/sign it off/i.test(title)) {
    await left.getByLabel(/Analyst/).fill("Ada");
    await click(left.getByRole("radio", { name: "Stays open" }));
    await click(left.getByRole("button", { name: /sign the file/i }));
    continue;
  }
  // Dark check
  if (/actually dark/i.test(title)) {
    const boxes = panel.locator('button[aria-pressed="false"]');
    while (await boxes.count()) await click(boxes.first());
    await click(primary);
    continue;
  }
  // Watching: tap "I see light" when the sleeve view shows a glow, then finish
  const see = btn(panel, /^I see light/);
  if (await panel.getByRole("timer").count()) {
    const secs = Number((await panel.getByRole("timer").getAttribute("aria-label").catch(() => "0"))?.split(" ")[0] ?? 0);
    if (secs >= 16 && !fs.readdirSync(out).some((f) => f.includes(`glow-${title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`))) await snap(`glow-${title}`);
    if ((await see.count()) && (await see.isEnabled())) {
      const glow = await lab.locator('[role=img][aria-label^="Looking into the sleeve"] span').first().evaluate((e) => Number(getComputedStyle(e).opacity)).catch(() => 0);
      if (glow > 0.12) {
        await snap("glow");
        await click(see);
      }
    }
    const up = btn(panel, /Time's up/);
    if (await up.count()) {
      await snap("watched");
      await click(up);
    } else await p.waitForTimeout(500);
    continue;
  }
  // Evidence log
  if (await panel.getByRole("radiogroup", { name: "Saw light?" }).count()) {
    const first = await panel.locator("p", { hasText: "Seconds to first light" }).innerText();
    const saw = !/didn't tap/.test(first);
    await click(panel.getByRole("radio", { name: saw ? "Yes" : "No", exact: true }));
    await click(panel.getByRole("radio", { name: "Sure", exact: true }));
    await click(panel.getByRole("radio").filter({ hasText: saw ? "3" : "0" }).first());
    await click(primary);
    continue;
  }
  // Multiple choice: choose A
  const choice = panel.locator("fieldset button").first();
  if (await choice.count()) {
    await click(choice);
    continue;
  }
  // Bench: the bench ring, or the big button
  if ((await primary.count()) && (await primary.isEnabled())) {
    if (viaBench && (await lab.locator('button[aria-label$="(tap here)"]').count())) {
      await p.waitForTimeout(1400);
      await lab.locator('button[aria-label$="(tap here)"]').click();
    } else await click(primary);
    await p.waitForTimeout(1900);
    continue;
  }
  await p.waitForTimeout(400);
}
const finalTitle = await panel.locator("h2").first().innerText().catch(() => "");
if (/glow is evidence/i.test(finalTitle)) {
  await p.waitForTimeout(3500);
  await snap("package-reveal");
  console.log("demo finished, screens:", shot, "\nconsole errors:", errors.length ? errors : "none");
  await browser.close();
  process.exit(errors.length ? 1 : 0);
}
const done = /case file closed/i.test(finalTitle);
console.log("finished:", done, "screens:", shot);
if (done) {
  await click(panel.getByRole("button", { name: /^(Finish|Save results|Hand in my results)/ }));
  await p.waitForTimeout(400);
  console.log("after saving:", await panel.getByRole("status").innerText().catch(() => "no message"));
}
console.log("console errors:", errors.length ? errors : "none");
await browser.close();
process.exit(done && !errors.length ? 0 : 1);
