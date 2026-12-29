// Pre-renders the Luminol lab: drives the dev-only /dev/lab-render page in Chrome, saves every layer, sprite and
// close-up as WebP in public/labs/luminol/, and writes the stage data (sprite boxes and anchor points) the 2D lab uses.
// Usage: npm run dev, then: node scripts/labs/render-luminol.mjs [baseURL] [--preview <file.jpg>]
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const base = process.argv[2]?.startsWith("http") ? process.argv[2] : "http://localhost:3000";
const previewAt = process.argv.indexOf("--preview");
const preview = previewAt > 0 ? process.argv[previewAt + 1] : null;
const out = path.join(process.cwd(), "public/labs/luminol");
const dataFile = path.join(process.cwd(), "src/components/labs/luminol/stage-data.json");
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(process.cwd(), "public/kits"), { recursive: true });

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("pageerror", String(e)));
page.on("console", (m) => m.type() === "error" && console.log("console", m.text().slice(0, 300)));
await page.goto(`${base}/dev/lab-render`, { waitUntil: "load" });
await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 120_000 });
await page.evaluate(() => document.fonts.ready);

const grab = async (job) => Buffer.from((await page.evaluate((j) => window.__lab.render(j), job)).split(",")[1], "base64");

if (preview) {
  await sharp(await grab({ kind: "full" })).resize(1600).jpeg({ quality: 80 }).toFile(preview);
  console.log("preview written");
  await browser.close();
  process.exit(0);
}

const data = { width: 2560, height: 1440, layers: {}, sprites: {}, items: {}, anchors: await page.evaluate(() => window.__lab.anchors()) };

// Full-frame layers: the wall (opaque, far) and the bench (with transparency above it).
for (const kind of ["wall", "bench"]) {
  const png = await grab({ kind });
  await sharp(png).webp({ quality: kind === "wall" ? 78 : 84, alphaQuality: 90, effort: 6 }).toFile(path.join(out, `${kind}.webp`));
  data.layers[kind] = `${kind}.webp`;
}

// Sprites: trimmed to their visible box, with the offset kept so they land exactly where they belong.
const ids = await page.evaluate(() => window.__lab.sprites);
for (const id of ids) {
  const png = await grab({ kind: "sprite", id });
  const { data: buf, info } = await sharp(png).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true });
  const file = `sprite-${id}.webp`;
  await sharp(buf).webp({ quality: 86, alphaQuality: 95, effort: 6 }).toFile(path.join(out, file));
  data.sprites[id] = { file, x: -(info.trimOffsetLeft ?? 0), y: -(info.trimOffsetTop ?? 0), w: info.width, h: info.height };
}

// Close-ups for the inspector, square, transparent.
const items = await page.evaluate(() => window.__lab.items);
for (const id of items) {
  const png = await grab({ kind: "item", id, size: 1100 });
  const file = `item-${id}.webp`;
  await sharp(png).trim({ threshold: 0 }).webp({ quality: 86, alphaQuality: 95, effort: 6 }).toFile(path.join(out, file));
  data.items[id] = file;
}

// The catalog picture: the opened kit from above, transparent background.
await sharp(await grab({ kind: "flatlay" })).trim({ threshold: 0 }).webp({ quality: 86, alphaQuality: 95, effort: 6 }).toFile(path.join(process.cwd(), "public/kits/luminol-flatlay.webp"));

fs.writeFileSync(dataFile, JSON.stringify(data, null, 1) + "\n");
const total = fs.readdirSync(out).reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
console.log(`wrote ${Object.keys(data.sprites).length} sprites, ${items.length} close-ups; ${(total / 1024).toFixed(0)} KB total`);
await browser.close();
