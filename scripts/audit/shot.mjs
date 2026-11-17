// One screenshot. Usage: node scripts/audit/shot.mjs <url> <out.jpg> [width=1440] [light|dark] [storageState.json]
import { chromium } from "@playwright/test";
const [url, out, width = "1440", scheme = "light", state] = process.argv.slice(2);
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: +width, height: +width < 500 ? 844 : 900 }, colorScheme: scheme, reducedMotion: "reduce", storageState: state || undefined });
const p = await ctx.newPage();
p.on("console", (m) => m.type() === "error" && console.log("console error:", m.text().slice(0, 300)));
p.on("pageerror", (e) => console.log("page error:", String(e).slice(0, 300)));
const r = await p.goto(url, { waitUntil: "networkidle" });
await p.evaluate(() => document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-in")));
await p.screenshot({ path: out, fullPage: true, type: "jpeg", quality: 60 });
console.log(r.status(), p.url());
await b.close();
