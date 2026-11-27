import { test, type Page } from "@playwright/test";
import { expectAccessible } from "./helpers/a11y";

// The new teacher side (Teach, a lesson's three tabs, Orders, Curie, My teaching) in light and dark must pass axe
// (WCAG 2.2 AA) with no violations, signed in as a teacher with a class. Runs in CI with the public pages.

async function teacherWithClass(page: Page) {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  await page.goto("/signin?as=teacher");
  await page.getByRole("link", { name: /continue with google/i }).click();
  await page.getByLabel("Teacher email").fill(`a11y-${stamp}@a11y-${stamp}.test`);
  await page.getByLabel("Display name").fill("Ally Check");
  await page.getByRole("button", { name: /continue as this teacher/i }).click();
  await page.waitForURL(/onboarding/);
  await page.getByText("Teacher", { exact: true }).click();
  await page.getByRole("button", { name: /continue/i }).click();
  await page.getByLabel("School name").fill(`A11y School ${stamp}`);
  await page.locator("form:has(#school-name) input[name=agree]").check();
  await page.getByRole("button", { name: /create school/i }).click();
  await page.waitForURL(/\/(teach|dashboard)(\?|$)/);
  await page.goto("/plans");
  await page.getByRole("button", { name: /start 30-day free trial/i }).click();
  await page.waitForLoadState("networkidle");
  await page.goto("/teach");
  await page.getByLabel("Class name").fill("Period 1");
  await page.getByRole("button", { name: "Create class" }).click();
  await page.waitForURL(/class=/);
}

const PAGES = [
  ["Teach", "/teach"],
  ["results", "/teach?results=1"],
  ["lesson Teach tab", "/lessons/luminol-a3-find-your-limit"],
  ["lesson Prep tab", "/lessons/luminol-a3-find-your-limit?tab=prep"],
  ["lesson Answers tab", "/lessons/luminol-a3-find-your-limit?tab=answers"],
  ["Orders", "/orders"],
  ["Curie", "/curie"],
  ["My teaching", "/curie/teaching"],
  ["My school", "/teach/school"],
] as const;

for (const theme of ["light", "dark"] as const) {
  test(`teacher pages, ${theme}, have no accessibility violations`, async ({ page, context, baseURL }) => {
    test.setTimeout(300_000);
    await context.addCookies([{ name: "cc_theme", value: theme, url: baseURL! }]);
    await page.emulateMedia({ colorScheme: theme });
    await teacherWithClass(page);
    for (const [label, path] of PAGES) {
      await page.goto(path, { waitUntil: "load" });
      await expectAccessible(page, `${theme} teacher ${label}`);
    }
  });
}
