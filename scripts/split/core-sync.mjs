// Copies the shared code ('core', listed in core.json) from this repo into the Studio repo, and stamps core.lock there
// with a fingerprint of every file, so Studio can prove its copy is untouched and says which commit it came from.
// Usage: node scripts/split/core-sync.mjs <studio repo dir>          copy core into Studio
//        node scripts/split/core-sync.mjs <studio repo dir> --check  only report differences (exit 1 if any)
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = process.cwd();
const [dest] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const check = process.argv.includes("--check");
if (!dest || !fs.existsSync(dest)) {
  console.error("Usage: node scripts/split/core-sync.mjs <studio repo dir> [--check]");
  process.exit(2);
}
const { paths } = JSON.parse(fs.readFileSync(path.join(here, "core.json"), "utf8"));

const filesUnder = (root, rel) => {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return [rel];
  return fs.readdirSync(full).flatMap((f) => (f === ".DS_Store" ? [] : filesUnder(root, path.join(rel, f))));
};
const hash = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const src = paths.flatMap((p) => filesUnder(here, p)).sort();
const dst = paths.flatMap((p) => filesUnder(dest, p)).sort();
const changed = src.filter((f) => !fs.existsSync(path.join(dest, f)) || hash(path.join(here, f)) !== hash(path.join(dest, f)));
const extra = dst.filter((f) => !src.includes(f));

if (check) {
  if (!changed.length && !extra.length) console.log(`core is in sync (${src.length} files)`);
  else console.log(`core differs: ${changed.length} changed or missing, ${extra.length} extra in Studio\n${[...changed.map((f) => `  ~ ${f}`), ...extra.map((f) => `  - ${f}`)].slice(0, 40).join("\n")}`);
  process.exit(changed.length || extra.length ? 1 : 0);
}

for (const f of changed) {
  fs.mkdirSync(path.dirname(path.join(dest, f)), { recursive: true });
  fs.copyFileSync(path.join(here, f), path.join(dest, f));
}
for (const f of extra) fs.rmSync(path.join(dest, f));
const commit = (() => {
  try {
    return execSync("git rev-parse --short HEAD", { cwd: here }).toString().trim() + (execSync("git status --porcelain", { cwd: here }).toString().trim() ? "+local changes" : "");
  } catch {
    return "unknown";
  }
})();
const files = Object.fromEntries(src.map((f) => [f, hash(path.join(here, f))]));
fs.writeFileSync(path.join(dest, "core.lock"), JSON.stringify({ about: "Shared code copied from curiocrate-materials. Don't edit these files here: edit them there and run npm run core:sync. scripts/core-check.mjs verifies this list.", from: commit, synced: new Date().toISOString(), paths, files }, null, 1) + "\n");
console.log(`core synced to ${dest}: ${changed.length} updated, ${extra.length} removed, ${src.length} files (from ${commit})`);
