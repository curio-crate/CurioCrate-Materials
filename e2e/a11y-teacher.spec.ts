import { test, type Page } from "@playwright/test";
import { expectAccessible } from "./helpers/a11y";

// The teacher side (Home, Classes and every class tab, Library, a lesson, Orders, My teaching, the Curie widget) in light and dark must pass axe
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
  await page.goto("/classes");
  await page.getByLabel(/class name/i).first().fill("Period 1");
  await page.getByRole("button", { name: /create class/i }).click();
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}/);
  return new URL(page.url()).pathname;
}

for (const theme of ["light", "dark"] as const) {
  test(`teacher pages, ${theme}, have no accessibility violations`, async ({ page, context, baseURL }) => {
    test.setTimeout(300_000);
    await context.addCookies([{ name: "cc_theme", value: theme, url: baseURL! }]);
    await page.emulateMedia({ colorScheme: theme });
    const cls = await teacherWithClass(page);
    const pages = [
      ["Home", "/dashboard"],
      ["Classes", "/classes"],
      ["class Lessons", cls],
      ["class Students", `${cls}?tab=students`],
      ["class Results", `${cls}?tab=results`],
      ["class Settings", `${cls}?tab=settings`],
      ["Library", "/library"],
      ["lesson", "/lessons/luminol-a0-predict"],
      ["Orders", "/orders"],
      ["My teaching", "/curie/teaching"],
    ];
    for (const [label, path] of pages) {
      await page.goto(path, { waitUntil: "load" });
      await expectAccessible(page, `${theme} teacher ${label}`);
    }
    // the Curie corner widget, open
    await page.goto("/dashboard", { waitUntil: "load" });
    await page.getByRole("button", { name: /Ask Curie/ }).click();
    await page.getByRole("dialog", { name: /Curie/ }).waitFor();
    await expectAccessible(page, `${theme} teacher Curie widget`);
  });
}
