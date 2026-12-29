// Turns the 18 original chemistry labs (their source folder, passed as an argument) into code-mode starting points for
// the Playground. Their code is copied as it is. Usage: node scripts/labs/make-templates.mjs ../StuffyLabs/labs
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const from = process.argv[2];
const to = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/lib/lab-studio/templates");
const raw = JSON.parse(await readFile(path.join(from, "index.json"), "utf8"));
const list = Array.isArray(raw) ? raw : (raw.labs ?? Object.values(raw));
const out = [];
for (let i = 0; i < list.length; i++) {
  const meta = list[i];
  const n = String(i + 1).padStart(2, "0");
  const source = await readFile(path.join(from, `lab${n}.js`), "utf8");
  const text = (v, max) => String(v ?? "").replace(/<[^>]+>/g, "").slice(0, max);
  const standards = [...new Set(String(meta.standards ?? "").match(/HS-[A-Z]+\d-\d+/g) ?? [])].slice(0, 12).map((code) => ({ framework: "NGSS", code, title: "" }));
  const id = `chem-${n}`;
  const title = text(meta.title, 100);
  const summary = text(meta.blurb ?? meta.summary ?? meta.line, 400);
  const spec = { v: 1, mode: "code", title, summary, standards, code: `window.LAB = ${JSON.stringify(meta)};\n${source}` };
  await writeFile(path.join(to, `${id}.json`), JSON.stringify(spec) + "\n");
  out.push({ id, title, summary });
}
await writeFile(path.join(to, "code-labs.json"), JSON.stringify(out, null, 1) + "\n");
console.log(out.length, "templates");
