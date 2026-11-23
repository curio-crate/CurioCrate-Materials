// Drives the Luminol lab end to end in Chrome: taps the kit lid in the 3D view, then completes every step with the
// lab's own controls, taking screenshots along the way. Exits non-zero if the lab can't be finished.
// Usage: node scripts/audit/lab-run.mjs <url> <outDir> [width=1440]
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [url, out, width = "1440"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: +width, height: +width < 500 ? 844 : 900 } });
const errors = [];
p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
p.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 300)));
const shot = async (name) => {
  await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 62 });
};
const objective = () => p.locator("[class*=objective]").first().innerText().catch(() => "");

await p.goto(url, { waitUntil: "networkidle" });
await p.locator('section[aria-label="Luminol Forensics Kit online lab"]').scrollIntoViewIfNeeded();
await p.waitForTimeout(2500);
await shot("01-intro");
await p.getByRole("button", { name: /open the case/i }).click();
await p.waitForTimeout(2000);
await shot("02-kit-closed");

// Tap the lid in the 3D view: the camera frames the kit in the middle of the stage.
const box = await p.locator("canvas").first().boundingBox();
await p.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.58);
await p.waitForTimeout(900);
const tapped = !/Open the Luminol/.test(await objective());
if (!tapped) await p.getByRole("button", { name: "Open the lid" }).click();
console.log("lid opened by tapping the 3D view:", tapped);
await p.waitForTimeout(2800);
await shot("03-kit-open");

const panel = p.locator('aside[aria-label="Lab controls and evidence"]');
// Pick up an item from the Kit list: the close-up inspector.
await panel.getByRole("tab", { name: "Kit" }).click();
await panel.getByRole("button", { name: "Inspect" }).nth(1).click();
await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/04-inspector.jpg`, type: "jpeg", quality: 62 });
await p.locator("dialog[open]").getByRole("button", { name: "Put it back" }).click();
await panel.getByRole("tab", { name: "This step" }).click();
const taken = new Set();
for (let i = 0; i < 200; i++) {
  if (await p.getByRole("heading", { name: "Case file closed." }).count()) break;
  const dialog = p.locator("dialog[open]");
  if (await dialog.count()) {
    if (!taken.has("inspect")) {
      await shot("04-inspector");
      taken.add("inspect");
    }
    await dialog.getByRole("button", { name: "Put it back" }).click();
    await p.waitForTimeout(400);
    continue;
  }
  const obj = await objective();
  const watch = panel.getByRole("button", { name: /^Watch for 30 seconds/ });
  if (await watch.count()) {
    await watch.click();
    await p.waitForTimeout(7000);
    for (const [match, key, name] of [[/CONTROL/, "control", "05-control-water"], [/tube 1\b/, "glow1", "06-glow-tube1"], [/tube 5\b/, "glow5", "06b-glow-tube5"]]) {
      if (match.test(obj) && !taken.has(key)) {
        await shot(name);
        taken.add(key);
      }
    }
    continue;
  }
  const choices = panel.locator("fieldset button");
  if (await choices.count()) {
    const legend = await panel.locator("legend").first().innerText();
    if (/will still glow/.test(legend)) await choices.nth(2).click();
    else if (/^Did CONTROL/.test(legend)) await panel.getByRole("button", { name: "No glow" }).click();
    else if (/^Did POSITIVE/.test(legend)) await panel.getByRole("button", { name: /Yes, it glowed/ }).click();
    else if (/^Rate the glow/.test(legend)) {
      const seen = await p.locator("text=/You see /").first().innerText().catch(() => "");
      await choices.nth(/bright/.test(seen) ? 3 : /dim/.test(seen) ? 2 : /faint/.test(seen) ? 1 : 0).click();
    } else if (/limit of detection/.test(legend)) {
      await shot("07-evidence");
      await panel.getByRole("button", { name: /^Tube 5/ }).click();
    }
    await p.waitForTimeout(300);
    continue;
  }
  const finish = panel.getByRole("button", { name: "Close the case file" });
  if (await finish.count()) {
    await finish.click();
    continue;
  }
  const next = panel.locator("button.btn-block").first();
  if (await next.count()) {
    if (/Pour solution A and solution B into the CONTROL/.test(obj) && !taken.has("pour")) {
      await next.click();
      await p.waitForTimeout(600);
      await shot("04b-pouring");
      taken.add("pour");
      await p.waitForTimeout(800);
      continue;
    }
    await next.click();
    await p.waitForTimeout(1200);
    continue;
  }
  console.log("stuck at:", obj);
  break;
}
await p.waitForTimeout(1500);
await shot("08-report");
const finished = (await p.getByRole("heading", { name: "Case file closed." }).count()) > 0;
console.log("finished:", finished);
await p.getByRole("button", { name: /^(Finish|Save results|Hand in my results)$/ }).click().catch(() => {});
await p.waitForTimeout(500);
console.log("after saving:", await p.locator(".alert-success").first().innerText().catch(() => "no message"));
console.log("console errors:", errors.length ? errors : "none");
await browser.close();
process.exit(finished && !errors.length ? 0 : 1);
