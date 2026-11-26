import { test } from "@playwright/test";
import { expectAccessible } from "./helpers/a11y";

// Every public page, in light and dark, must pass axe (WCAG 2.2 AA) with no violations (brief §8). Runs in CI.
const PAGES = ["/", "/demo", "/signin", "/join", "/plans", "/kits/luminol", "/privacy", "/terms", "/schools/it", "/student/forgot"];

for (const theme of ["light", "dark"] as const) {
  test.describe(`public pages, ${theme}`, () => {
    test.use({ colorScheme: theme });
    for (const path of PAGES) {
      test(`${path} has no accessibility violations`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: "cc_theme", value: theme, url: baseURL! }]);
        await page.goto(path, { waitUntil: "load" });
        await expectAccessible(page, `${theme} ${path}`);
      });
    }
  });
}
