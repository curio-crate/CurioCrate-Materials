// Walks the first-run teacher and student flow in Chrome and screenshots each screen:
// new teacher → home checklist → library → create class → switch on lessons → student joins → student home →
// lesson → mark as done → student home with progress → teacher home with the class card.
// Usage: node scripts/audit/teacher-flow.mjs <baseURL> <outDir> [width=1366]
import { chromium, expect } from "@playwright/test";
import fs from "node:fs";

const [base, out, width = "1366"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const vp = { width: +width, height: +width < 500 ? 844 : 768 };
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const watch = (p, who) => {
  p.on("console", (m) => m.type() === "error" && errors.push(`${who}: ${m.text().slice(0, 200)}`));
  p.on("pageerror", (e) => errors.push(`${who} pageerror: ${String(e).slice(0, 200)}`));
  p.on("response", (r) => r.status() >= 400 && errors.push(`${who}: ${r.status()} ${r.url().replace(base, "")} (on ${p.url().replace(base, "")})`));
};
const shot = async (p, name) => {
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 60, fullPage: true });
};
const stamp = Date.now().toString(36);
const pages = [];
process.on("unhandledRejection", async (e) => {
  console.log("FAILED:", String(e).split("\n")[0]);
  for (const [i, p] of pages.entries()) {
    console.log(`  page ${i} at ${p.url()}`);
    await p.screenshot({ path: `${out}/zz-failed-${i}.jpg`, type: "jpeg", quality: 60, fullPage: true }).catch(() => {});
  }
  await browser.close();
  process.exit(1);
});

// Teacher
const t = await (await browser.newContext({ baseURL: base, viewport: vp })).newPage();
watch(t, "teacher");
pages.push(t);
await t.goto("/signin?as=teacher");
await t.getByRole("link", { name: /continue with google/i }).click();
await t.getByLabel("Teacher email").fill(`flow-${stamp}@flow-${stamp}.test`);
await t.getByLabel("Display name").fill("Ada Rivera");
await t.getByRole("button", { name: /continue as this teacher/i }).click();
await t.waitForURL(/onboarding/);
await shot(t, "00-i-am-a");
await t.getByText("Teacher", { exact: true }).click();
await t.getByRole("button", { name: /continue/i }).click();
await t.getByLabel("School name").waitFor();
await t.getByLabel("School name").fill(`Flow School ${stamp}`);
await t.locator("form:has(#school-name) input[name=agree]").check();
await t.getByRole("button", { name: /create school/i }).click();
await t.waitForURL(/dashboard/);
await shot(t, "01-teacher-home-new");

await t.goto("/library");
await shot(t, "02-library");
await t.getByLabel("Search").fill("dilution");
await shot(t, "03-library-search");

await t.goto("/classes");
await t.locator("#class-name").fill("Period 3 Science");
await t.getByRole("button", { name: /create class/i }).click();
await t.waitForURL(/\/classes\/[0-9a-f-]{36}/);
const classPath = new URL(t.url()).pathname;
const switches = t.locator("button.sx-switch");
const n = Math.min(3, await switches.count());
for (let i = 0; i < n; i++) {
  await switches.nth(i).click();
  await expect(switches.nth(i)).toHaveAttribute("aria-pressed", "true");
}
await shot(t, "04-class-lessons-on");
const code = (await t.getByTestId("join-code").first().innerText()).replace(/^Code:\s*/i, "").replace(/[^A-Z]/g, "");

// Student
const s = await (await browser.newContext({ baseURL: base, viewport: vp })).newPage();
watch(s, "student");
pages.push(s);
await s.goto(`/join/${code}`);
await shot(s, "05-student-confirm");
await s.getByRole("button", { name: /join class/i }).click();
await s.waitForURL(/\/class/);
await shot(s, "06-student-home");
await s.getByRole("link", { name: /^Start:/ }).click();
await s.waitForURL(/\/lessons\//);
await s.locator("#finish").scrollIntoViewIfNeeded();
await shot(s, "07-lesson-finish");
await s.getByRole("button", { name: /mark as done/i }).click();
await s.waitForURL(/done=1/);
await shot(s, "08-lesson-done");
await s.goto("/class");
await shot(s, "09-student-home-progress");

// Teacher sees it
await t.goto("/dashboard");
await shot(t, "10-teacher-home-running");
await t.goto(`${classPath}?tab=results`);
await shot(t, "11-results");

console.log("console errors:", errors.length ? errors : "none");
await browser.close();
