// Screenshots pages in light and dark at a given width, logging console errors.
// Usage: node scripts/audit/page-shots.mjs <baseURL> <outDir> <width> <path...>   (path may end with #click=<selector>)
import { chromium } from "@playwright/test";
import fs from "node:fs";
const [base, out, width, ...paths] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
for (const theme of ["light", "dark"]) {
  const ctx = await b.newContext({ viewport: { width: +width, height: +width < 500 ? 844 : 800 }, colorScheme: theme });
  await ctx.addCookies([{ name: "cc_theme", value: theme, url: base }]);
  const p = await ctx.newPage();
  const errs = [];
  p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 160)));
  for (const raw of paths) {
    const [path, click] = raw.split("#click=");
    await p.goto(base + path, { waitUntil: "load", timeout: 90000 });
    await p.waitForTimeout(1200);
    if (click) {
      await p.locator(click).first().click();
      await p.waitForTimeout(800);
    }
    const name = `${theme}-${path.replace(/[^a-z0-9]+/gi, "_") || "home"}${click ? "-click" : ""}`;
    await p.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 55, fullPage: !click });
  }
  console.log(theme, "errors:", errs.length ? errs : "none");
  await ctx.close();
}
await b.close();
